import {Router} from 'express';import bcrypt from 'bcryptjs';import jwt from 'jsonwebtoken';import {pool} from '../config/db.js';import {requireAuth,requireAdmin} from '../middleware/auth.js';import {lookupBarcode} from '../services/foodService.js';import {explainFood} from '../services/aiService.js';
const r=Router();
r.post('/auth/register',async(req,res,next)=>{try{const {name,email,password}=req.body;if(!name||!email||!password||password.length<8)return res.status(422).json({success:false,error:{message:'Name, valid email, and password of 8+ characters required'}});const hash=await bcrypt.hash(password,12);const [x]=await pool.execute('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)',[name,email.toLowerCase(),hash]);res.status(201).json({success:true,data:{id:x.insertId,name,email}})}catch(e){if(e.code==='ER_DUP_ENTRY')return res.status(409).json({success:false,error:{message:'Email already registered'}});next(e)}});
r.post('/auth/login',async(req,res,next)=>{try{const [u]=await pool.execute('SELECT * FROM users WHERE email=? AND is_active=1',[String(req.body.email||'').toLowerCase()]);if(!u.length||!(await bcrypt.compare(req.body.password||'',u[0].password_hash)))return res.status(401).json({success:false,error:{message:'Invalid credentials'}});const token=jwt.sign({sub:u[0].id},process.env.JWT_SECRET,{expiresIn:process.env.JWT_EXPIRES_IN||'1d'});res.json({success:true,data:{token,user:{id:u[0].id,name:u[0].name,email:u[0].email,role:u[0].role}}})}catch(e){next(e)}});
r.get('/auth/me',requireAuth,(req,res)=>res.json({success:true,data:{user:req.user}}));
r.get('/foods/barcode/:barcode',async(req,res,next)=>{try{const food=await lookupBarcode(req.params.barcode);if(!food)return res.status(404).json({success:false,error:{message:'Food barcode not found'}});const n=food.nutrition;await pool.execute(`INSERT INTO foods(barcode,name,brand,image_url,energy_kcal,protein_g,carbohydrate_g,fat_g,sugars_g,fiber_g,sodium_mg,ingredients,allergens,data_source) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name),brand=VALUES(brand)`,[food.barcode,food.name,food.brand,food.imageUrl,n.energyKcal,n.proteinG,n.carbohydrateG,n.fatG,n.sugarsG,n.fiberG,n.sodiumMg,food.ingredients,food.allergens,food.source]);res.json({success:true,data:{food}})}catch(e){next(e)}});
r.post('/foods',requireAuth,async(req,res,next)=>{
 try{
  const f=req.body;
  const name=String(f.name||'').trim();

  if(!name){
   return res.status(422).json({
    success:false,
    error:{message:'Food name is required'}
   });
  }

  const numeric=(v)=>{
   if(v===undefined||v===null||v==='')return null;
   const n=Number(v);
   return Number.isFinite(n)&&n>=0?n:null;
  };

  const [result]=await pool.execute(
   `INSERT INTO foods
   (name,barcode,brand,energy_kcal,protein_g,carbohydrate_g,fat_g,sugars_g,fiber_g,sodium_mg,data_source)
   VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
   [
    name,
    f.barcode||null,
    f.brand||null,
    numeric(f.energyKcal),
    numeric(f.proteinG),
    numeric(f.carbohydrateG),
    numeric(f.fatG),
    numeric(f.sugarsG),
    numeric(f.fiberG),
    numeric(f.sodiumMg),
    'User entry'
   ]
  );

  res.status(201).json({
   success:true,
   data:{id:result.insertId,name}
  });
 }catch(e){
  if(e.code==='ER_DUP_ENTRY'){
   return res.status(409).json({
    success:false,
    error:{message:'That barcode is already registered'}
   });
  }
  next(e);
 }
});
r.get('/foods/search',async(req,res,next)=>{try{const q=String(req.query.q||'').trim();if(q.length<2)return res.status(422).json({success:false,error:{message:'Enter at least two characters'}});const [foods]=await pool.execute('SELECT id,barcode,name,brand,energy_kcal,protein_g,carbohydrate_g,fat_g FROM foods WHERE name LIKE ? OR brand LIKE ? LIMIT 30',[`%${q}%`,`%${q}%`]);res.json({success:true,data:{foods}})}catch(e){next(e)}});
r.post('/ai/explain',async(req,res,next)=>{try{if(!req.body.food?.name||!req.body.food?.nutrition)return res.status(422).json({success:false,error:{message:'Food name and nutrition object required'}});res.json({success:true,data:await explainFood(req.body.food)})}catch(e){next(e)}});
r.post('/diary',requireAuth,async(req,res,next)=>{try{const {foodName,barcode,servings=1,notes}=req.body;if(!foodName||!Number.isFinite(+servings)||+servings<=0||+servings>20)return res.status(422).json({success:false,error:{message:'Food name and serving quantity between 0 and 20 required'}});const [x]=await pool.execute('INSERT INTO food_diary(user_id,food_name,barcode,servings,notes) VALUES(?,?,?,?,?)',[req.user.id,foodName,barcode||null,+servings,notes||null]);res.status(201).json({success:true,data:{id:x.insertId}})}catch(e){next(e)}});
r.get('/diary',requireAuth,async(req,res,next)=>{try{const [entries]=await pool.execute('SELECT id,food_name,barcode,servings,notes,logged_at FROM food_diary WHERE user_id=? ORDER BY logged_at DESC LIMIT 100',[req.user.id]);res.json({success:true,data:{entries}})}catch(e){next(e)}});
r.delete('/diary/:id',requireAuth,async(req,res,next)=>{try{const [x]=await pool.execute('DELETE FROM food_diary WHERE id=? AND user_id=?',[req.params.id,req.user.id]);if(!x.affectedRows)return res.status(404).json({success:false,error:{message:'Entry not found'}});res.json({success:true})}catch(e){next(e)}});
r.post('/admin/foods',requireAuth,requireAdmin,async(req,res,next)=>{try{const f=req.body;if(!f.name)return res.status(422).json({success:false,error:{message:'Food name required'}});const [x]=await pool.execute('INSERT INTO foods(name,barcode,brand,energy_kcal,protein_g,carbohydrate_g,fat_g,data_source) VALUES(?,?,?,?,?,?,?,?)',[f.name,f.barcode||null,f.brand||null,f.energyKcal??null,f.proteinG??null,f.carbohydrateG??null,f.fatG??null,'Admin entry']);res.status(201).json({success:true,data:{id:x.insertId}})}catch(e){next(e)}});
export default r;

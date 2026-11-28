import 'dotenv/config';import bcrypt from 'bcryptjs';import {pool} from './config/db.js';
const hash=await bcrypt.hash('ChangeMe123!',12);
await pool.execute("INSERT IGNORE INTO users(name,email,password_hash,role) VALUES('EcoBite Admin','admin@ecobite.local',?,'admin')",[hash]);
await pool.execute("INSERT IGNORE INTO foods(barcode,name,brand,energy_kcal,protein_g,carbohydrate_g,fat_g,data_source) VALUES('4800012345678','Sample Oat Cereal','Demo Brand',380,10,68,7,'Demo data')");
console.log('Seed complete. Change the demo admin password immediately.');await pool.end();

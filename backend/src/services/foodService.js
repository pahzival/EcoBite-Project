export async function lookupBarcode(barcode){
 if(!/^\d{8,14}$/.test(String(barcode)))return null;
 const r=await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`,{headers:{'User-Agent':process.env.OPEN_FOOD_FACTS_USER_AGENT||'EcoBite/1.0'}});
 if(!r.ok)throw Error('Food database unavailable');
 const d=await r.json();if(d.status!==1||!d.product)return null;
 const p=d.product,n=p.nutriments||{},v=k=>n[k+'_100g']==null?null:Number(n[k+'_100g']);
 return {barcode:String(barcode),name:p.product_name||p.product_name_en||'Unnamed food',brand:p.brands||null,imageUrl:p.image_front_url||null,ingredients:p.ingredients_text||null,allergens:p.allergens||null,basis:'per 100 g',source:'Open Food Facts',nutrition:{energyKcal:v('energy-kcal'),proteinG:v('proteins'),carbohydrateG:v('carbohydrates'),fatG:v('fat'),sugarsG:v('sugars'),fiberG:v('fiber'),sodiumMg:n.sodium_100g==null?null:Number(n.sodium_100g)*1000}};
}

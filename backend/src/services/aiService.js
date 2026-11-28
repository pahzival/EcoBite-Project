import {GoogleGenerativeAI} from '@google/generative-ai';
export async function explainFood(food){
 const n=food.nutrition||{},fallback=`${food.name}: available data per 100 g lists ${n.energyKcal??'unknown'} kcal, ${n.proteinG??'unknown'} g protein, ${n.carbohydrateG??'unknown'} g carbohydrates, and ${n.fatG??'unknown'} g fat. Some values may be missing. Check the package label for complete ingredient and allergen information.`;
 if(!process.env.GEMINI_API_KEY)return {answer:fallback,source:'fallback'};
 try{const ai=new GoogleGenerativeAI(process.env.GEMINI_API_KEY),model=ai.getGenerativeModel({model:'gemini-1.5-flash'});const prompt=`Explain these food label values in neutral, simple educational language. Use only the supplied values; never invent missing values. Do not diagnose, prescribe diets, set calorie limits, or make weight-loss recommendations. Mention that values are per 100 g and package labels should be checked. DATA: ${JSON.stringify(food)}`;const out=await model.generateContent(prompt);return {answer:out.response.text().slice(0,2500),source:'gemini'}}catch{return {answer:fallback,source:'fallback'}}
}

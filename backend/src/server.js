import 'dotenv/config';import app from './app.js';import {checkDB} from './config/db.js';
try{await checkDB();app.listen(process.env.PORT||3000,()=>console.log('EcoBite API running'))}catch(e){console.error(e);process.exit(1)}

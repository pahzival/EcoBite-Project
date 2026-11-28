const BASE=import.meta.env.VITE_API_URL||'http://localhost:3000/api/v1';
export async function api(path,opts={}){const {token,...rest}=opts;const r=await fetch(BASE+path,{...rest,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error?.message||'Request failed');return d.data}

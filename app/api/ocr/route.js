export async function POST(req){
 if(req.headers.get('x-pass')!==process.env.APP_PASSWORD)return Response.json({error:'auth'},{status:401});
 const {img}=await req.json();
 const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL||'gemini-2.0-flash'}:generateContent?key=${process.env.GEMINI_API_KEY}`,{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({contents:[{parts:[{text:'Extract from this phone photo/box/screen: imei (15 digits), name (phone model if visible), price (number if visible). Return JSON {"imei":"","name":"","price":""}, empty string if unknown.'},{inline_data:{mime_type:'image/jpeg',data:img}}]}],generationConfig:{responseMimeType:'application/json'}})});
 const j=await r.json();try{return Response.json(JSON.parse(j.candidates[0].content.parts[0].text))}catch{return Response.json({})}}

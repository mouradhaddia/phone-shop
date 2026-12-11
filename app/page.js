'use client';
import {useState,useEffect} from 'react';
import {MODELS,brandOf} from '../lib/models';
const shrink=f=>new Promise(r=>{const i=new Image();i.onload=()=>{const k=Math.min(1,1280/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=i.width*k;c.height=i.height*k;c.getContext('2d').drawImage(i,0,0,c.width,c.height);r(c.toDataURL('image/jpeg',.8).split(',')[1])};i.src=URL.createObjectURL(f)});
export default function Home(){
 const [pass,setPass]=useState('');const [open,setOpen]=useState(false);const [vendor,setVendor]=useState('');
 const [f,setF]=useState({name:'',price:'',imei:''});const [items,setItems]=useState([]);const [ed,setEd]=useState(null);
 const [fac,setFac]=useState(false);const [busy,setBusy]=useState('');const [done,setDone]=useState(null);
 useEffect(()=>setPass(localStorage.pass||''),[]);
 const H={'Content-Type':'application/json','x-pass':pass};
 const add=()=>{if(!f.name)return;const it={...f,brand:brandOf(f.name)};setItems(ed===null?[...items,it]:items.map((x,i)=>i===ed?it:x));setF({name:'',price:'',imei:''});setEd(null)};
 const ocr=async e=>{const file=e.target.files[0];if(!file)return;setBusy('Lecture IMEI...');
  const r=await fetch('/api/ocr',{method:'POST',headers:H,body:JSON.stringify({img:await shrink(file)})});const d=await r.json();
  setF(p=>({name:p.name||d.name||'',price:p.price||d.price||'',imei:d.imei||p.imei}));setBusy('');e.target.value=''};
 const sorted=[...items].sort((a,b)=>a.brand.localeCompare(b.brand));
 const total=items.reduce((s,x)=>s+(+x.price||0),0);
 const makePdf=async()=>{const {jsPDF}=await import('jspdf');const at=(await import('jspdf-autotable')).default;const d=new jsPDF();
  d.text(`Facture - ${vendor}`,14,16);d.setFontSize(10);d.text(new Date().toLocaleString(),14,22);
  at(d,{startY:28,head:[['Marque','Telephone','Prix','IMEI']],body:sorted.map(x=>[x.brand,x.name,x.price,x.imei||'-']),foot:[['','Total',total,'']]});return d};
 const save=async()=>{setBusy('Creation facture...');const d=await makePdf();const pdf=d.output('datauristring').split(',')[1];
  const r=await fetch('/api/invoice',{method:'POST',headers:H,body:JSON.stringify({vendor,items:sorted,pdf})});const j=await r.json();
  setBusy('');if(j.error)return alert(j.error);setDone({...j,blob:d.output('blob')})};
 const share=async()=>{const file=new File([done.blob],`${done.number}.pdf`,{type:'application/pdf'});
  if(navigator.canShare?.({files:[file]}))return navigator.share({files:[file],title:done.number});
  window.open('https://wa.me/?text='+encodeURIComponent(done.link))};
 if(!open)return <div className="w"><div className="c"><h3>Phone Shop</h3><input type="password" placeholder="Mot de passe" value={pass} onChange={e=>setPass(e.target.value)}/><button onClick={()=>{localStorage.pass=pass;setOpen(true)}}>Entrer</button></div></div>;
 return <div className="w">
  <button onClick={()=>{setItems([]);setVendor('');setDone(null);setFac(false)}}>+ Nouveau bon</button>
  <div className="c"><input placeholder="Nom du vendeur" value={vendor} onChange={e=>setVendor(e.target.value)}/>
   <input list="m" placeholder="Nom du telephone" value={f.name} onChange={e=>setF({...f,name:e.target.value})}/><datalist id="m">{MODELS.map(m=><option key={m} value={m}/>)}</datalist>
   <input type="number" inputMode="decimal" placeholder="Prix" value={f.price} onChange={e=>setF({...f,price:e.target.value})}/>
   <input inputMode="numeric" placeholder="IMEI (optionnel)" value={f.imei} onChange={e=>setF({...f,imei:e.target.value})}/>
   <input type="file" accept="image/*" capture="environment" onChange={ocr}/>
   <button onClick={add}>{ed===null?'Ajouter':'Enregistrer la modification'}</button>{busy&&<p>{busy}</p>}</div>
  <div className="c">{items.map((x,i)=><div className="l" key={i}><span>{x.name}<br/><small>{x.price} | {x.imei}</small></span>
   <span><button className="s" onClick={()=>{setF({name:x.name,price:x.price,imei:x.imei});setEd(i)}}>Modifier</button> <button className="r" onClick={()=>setItems(items.filter((_,j)=>j!==i))}>X</button></span></div>)}
   <b>{items.length} telephones | Total {total}</b></div>
  {items.length>0&&<button onClick={()=>setFac(!fac)}>Facture</button>}
  {fac&&<div className="c">{sorted.map((x,i)=><div className="l" key={i}><span>{x.brand} - {x.name}</span><span>{x.price} | {x.imei||'-'}</span></div>)}
   {!done?<button onClick={save} disabled={!vendor}>Creer PDF + Drive + Sheet</button>:<><p>OK {done.number}</p><button onClick={share}>Partager (WhatsApp / Telegram)</button><a href={done.link} target="_blank">Ouvrir sur Drive</a></>}</div>}
 </div>}

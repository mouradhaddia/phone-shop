const ip=[];
['3G','3GS','4','4S','5','5C','5S','6','6 Plus','6S','6S Plus','7','7 Plus','8','8 Plus','X','XR','XS','XS Max','SE'].forEach(m=>ip.push('iPhone '+m));
for(let n=11;n<=18;n++){ip.push(`iPhone ${n}`);if(n==12||n==13)ip.push(`iPhone ${n} mini`);if(n>=14&&n!=16&&n!=17)ip.push(`iPhone ${n} Plus`);if(n==16)ip.push('iPhone 16 Plus','iPhone 16e');if(n==17)ip.push('iPhone 17 Air');if(n>=12){ip.push(`iPhone ${n} Pro`,`iPhone ${n} Pro Max`)}}
const sm=[];
[[0,[1,2,3,5,6]],[1,[0,1,2,3,4,5,6]],[2,[0,1,2,3,4,5,6]],[3,[0,1,2,3,4,5,6]],[5,[0,1,2,3,4,5,6]],[7,[0,1,2,3]],[8,[0]],[9,[0]]].forEach(([a,bs])=>bs.forEach(b=>sm.push(`Samsung Galaxy A${a}${b}`)));
for(let s=6;s<=25;s++){sm.push(`Samsung Galaxy S${s}`,`Samsung Galaxy S${s}+`);if(s>=20)sm.push(`Samsung Galaxy S${s} Ultra`,`Samsung Galaxy S${s} FE`)}
export const MODELS=[...ip,...sm];
export const brandOf=n=>{const w=(n||'').trim().split(/\s+/)[0]||'Autre';return /^iphone/i.test(w)?'iPhone':w[0].toUpperCase()+w.slice(1)};

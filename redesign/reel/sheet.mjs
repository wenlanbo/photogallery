// contact sheet of the black & white film photos (for picking the reel)
import sharp from 'sharp'; import fs from 'fs';
const out=process.argv[2]; const p=JSON.parse(fs.readFileSync('photos/photos.json','utf8')).filter(x=>x.roll&&x.tone==='bw');
const C=7,T=300,L=22,comp=[];
for (const [i,x] of p.entries()) {
  const buf=await sharp(`photos/s/${x.id}.jpg`).resize(T,T,{fit:'contain',background:'#222'}).jpeg().toBuffer();
  const X=(i%C)*T, Y=Math.floor(i/C)*(T+L); comp.push({input:buf,left:X,top:Y});
  comp.push({input:Buffer.from(`<svg width="${T}" height="${L}"><rect width="100%" height="100%" fill="#fff"/><text x="4" y="16" font-size="14" font-family="monospace">${i+1} ${x.id.slice(-12)}</text></svg>`),left:X,top:Y+T});
}
await sharp({create:{width:C*T,height:Math.ceil(p.length/C)*(T+L),channels:3,background:'#fff'}}).composite(comp).jpeg({quality:80}).toFile(out);

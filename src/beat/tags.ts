/** Reads title, artist, album and cover from the player's own file. Nothing is looked up online. */
export type Tags = {title?:string;artist?:string;album?:string;cover?:Blob};
const text = (bytes:Uint8Array,label='utf-8') => new TextDecoder(label).decode(bytes).split('\0')[0].trim();
const LIMIT = 12*1024*1024;
const picture = (bytes:Uint8Array,type:string) => bytes.length && bytes.length<LIMIT && /^image\/(jpe?g|png|webp)$/i.test(type) ?
  new Blob([bytes.slice()],{type:type.replace('jpg','jpeg').toLowerCase()}) : undefined;

export function readTags(buffer:ArrayBuffer):Tags {
  const bytes=new Uint8Array(buffer), head=String.fromCharCode(...bytes.subarray(0,12));
  try {
    if (head.startsWith('ID3')) return id3(bytes);
    if (head.startsWith('fLaC')) return flac(bytes);
    if (head.slice(4,8)==='ftyp') return mp4(bytes);
  } catch { /* Damaged tags never block an import. */ }
  return {};
}
function id3(bytes:Uint8Array):Tags {
  const tags:Tags={}, version=bytes[3], view=new DataView(bytes.buffer,bytes.byteOffset);
  const safe=(at:number)=>bytes[at]<<21|bytes[at+1]<<14|bytes[at+2]<<7|bytes[at+3];
  const end=Math.min(bytes.length,10+safe(6)), small=version===2, names=small ? 3 : 4;
  let at=10;
  if (bytes[5]&64 && version>2) at+=version===4 ? safe(10) : view.getUint32(10)+4;
  while (at+(small ? 6 : 10)<end && bytes[at]) {
    const id=String.fromCharCode(...bytes.subarray(at,at+names));
    const size=small ? bytes[at+3]<<16|bytes[at+4]<<8|bytes[at+5] : version===4 ? safe(at+4) : view.getUint32(at+4);
    at+=small ? 6 : 10;
    if (size<=0 || at+size>end) break;
    const body=bytes.subarray(at,at+size), label=['iso-8859-1','utf-16','utf-16be','utf-8'][body[0]] ?? 'utf-8';
    const field=({TIT2:'title',TT2:'title',TPE1:'artist',TP1:'artist',TALB:'album',TAL:'album'} as const)[id as 'TIT2'];
    if (field) tags[field]=text(body.subarray(1),label).slice(0,120);
    else if ((id==='APIC' || id==='PIC') && !tags.cover) {
      let p=1, type:string;
      if (small) {type=String.fromCharCode(...body.subarray(1,4))==='PNG' ? 'image/png' : 'image/jpeg';p=4;}
      else {const stop=body.indexOf(0,1);type=text(body.subarray(1,stop));p=stop+1;}
      p++;
      if (body[0]===1 || body[0]===2) {while (p+1<body.length && (body[p] || body[p+1])) p+=2;p+=2;} else p=body.indexOf(0,p)+1;
      tags.cover=picture(body.subarray(p),type);
    }
    at+=size;
  }
  return tags;
}
function flac(bytes:Uint8Array):Tags {
  const tags:Tags={}, view=new DataView(bytes.buffer,bytes.byteOffset);
  for (let at=4;at+4<bytes.length;) {
    const kind=bytes[at]&127, last=bytes[at]&128, size=bytes[at+1]<<16|bytes[at+2]<<8|bytes[at+3];
    at+=4;
    if (kind===4) {
      let p=at+4+view.getUint32(at,true);
      const count=view.getUint32(p,true);
      p+=4;
      for (let i=0;i<count && p<at+size;i++) {
        const length=view.getUint32(p,true), row=text(bytes.subarray(p+4,p+4+length)), cut=row.indexOf('=');
        const field=row.slice(0,cut).toLowerCase();
        if (field==='title' || field==='artist' || field==='album') tags[field]=row.slice(cut+1).slice(0,120);
        p+=4+length;
      }
    } else if (kind===6 && !tags.cover) {
      const typeLength=view.getUint32(at+4), type=text(bytes.subarray(at+8,at+8+typeLength));
      const p=at+8+typeLength, note=view.getUint32(p), data=p+4+note+16;
      tags.cover=picture(bytes.subarray(data+4,data+4+view.getUint32(data)),type);
    }
    if (last) break;
    at+=size;
  }
  return tags;
}
function mp4(bytes:Uint8Array):Tags {
  const tags:Tags={}, view=new DataView(bytes.buffer,bytes.byteOffset);
  const walk=(from:number,to:number,path:string)=>{
    for (let at=from;at+8<=to;) {
      let size=view.getUint32(at), head=8;
      const name=String.fromCharCode(...bytes.subarray(at+4,at+8));
      if (size===1) {size=Number(view.getBigUint64(at+8));head=16;}
      if (size===0) size=to-at;
      if (size<head || at+size>to) return;
      if (['moov','udta','ilst'].includes(name)) walk(at+head,at+size,name);
      else if (name==='meta') walk(at+head+4,at+size,name);
      else if (path==='ilst') {
        const kind=view.getUint32(at+16), body=bytes.subarray(at+24,at+size);
        const field=({'©nam':'title','©ART':'artist','©alb':'album'} as const)[name as '©nam'];
        if (field) tags[field]=text(body).slice(0,120);
        else if (name==='covr') tags.cover=picture(body,kind===14 ? 'image/png' : 'image/jpeg');
      }
      at+=size;
    }
  };
  walk(0,bytes.length,'');
  return tags;
}
export function nameFromFile(fileName:string):Tags {
  const name=fileName.replace(/\.[^.]+$/,'').replace(/_/g,' ').replace(/^\d{1,3}[ .-]+(?=\D)/,'').trim();
  const cut=name.split(/\s+[-–—]\s+/);
  return cut.length>1 ? {artist:cut[0],title:cut.slice(1).join(' - ')} : {title:name};
}

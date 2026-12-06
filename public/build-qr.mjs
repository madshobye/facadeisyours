/** Reuses Portal's bundled QR encoder; no remote QR service receives the URL. */
import {writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const target='https://madshobye.github.io/facadeisyours/';
const context=vm.createContext({});
const encoderUrl='https://raw.githubusercontent.com/madshobye/Portal/68b0bea3f10b1f9bef684270dd6cce33a53ff2ac/experiments/rtcchat_v3/runtime/qrcodegen-local.js';
const response=await fetch(encoderUrl,{signal:AbortSignal.timeout(30000)});
if(!response.ok)throw Error(`QR encoder fetch failed: ${response.status}`);
const source=await response.text();
if(createHash('sha256').update(source).digest('hex')!=='6879331e1bf1c4bc0c379bc98f1893626c792c19218a0cab0572b2857b12bd56')throw Error('QR encoder checksum mismatch');
vm.runInContext(source,context);
const qr=vm.runInContext(`createQRCode(${JSON.stringify(target)})`,context);
const size=qr.size+8;let path='';
for(let y=0;y<qr.size;y++)for(let x=0;x<qr.size;x++)if(qr.getModule(x,y))path+=`M${x+4},${y+4}h1v1h-1z`;
// Independently decode the actual module grid with the repository's ZXing package.
const require=createRequire(import.meta.url);
const {QRCodeReader,BitMatrix}=require('@zxing/library');
const matrix=new BitMatrix(size*8,size*8);
for(let y=0;y<size*8;y++)for(let x=0;x<size*8;x++)if(qr.getModule(Math.floor(x/8)-4,Math.floor(y/8)-4))matrix.set(x,y);
const decoded=new QRCodeReader().decode({getBlackMatrix:()=>matrix});
if(decoded.getText()!==target)throw Error('QR decode did not match target');
await writeFile(new URL('facade-qr.svg',import.meta.url),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="Scan to control the Illutron facade"><rect width="${size}" height="${size}" fill="white"/><path d="${path}" fill="black"/></svg>\n`);
console.log(`Generated and independently decoded QR: ${target}`);

import {test} from '@e2e-dev/web';
import {expect} from 'e2e';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test.beforeEach(async({browser})=>{await browser.route('https://**',async route=>{await route.abort();});});

async function upload(browser:any,large=false){
 const data=await browser.evaluate((large:boolean)=>{
  const c=document.createElement('canvas');c.width=large?1200:192;c.height=large?900:144;
  const ctx=c.getContext('2d')!;const d=ctx.createImageData(c.width,c.height);
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=(y*c.width+x)*4;d.data[i]=Math.floor(x/5);d.data[i+1]=Math.floor(y/4);d.data[i+2]=100;d.data[i+3]=255;}
  ctx.putImageData(d,0,0);
  if(!large){ctx.fillStyle='white';ctx.fillRect(20,20,150,100);ctx.strokeStyle='black';ctx.lineWidth=3;ctx.strokeRect(20,20,150,100);}
  return c.toDataURL('image/png').split(',')[1];
 },large);
 const folder=mkdtempSync(join(tmpdir(),'scanner-upload-'));const file=join(folder,'synthetic.png');writeFileSync(file,Buffer.from(data,'base64'));
 try{await browser.locator('#imageInput').setInputFiles(file);await expect(browser.locator('#pipeline')).toBeVisible();}finally{rmSync(folder,{recursive:true,force:true});}
}
async function corners(browser:any, points:number[][]){
 const size=await browser.evaluate(()=>{const r=document.querySelector('#cornerCanvas')!.getBoundingClientRect();return {width:r.width,height:r.height};});
 for(const [x,y] of points)await browser.locator('#cornerCanvas').click({position:{x:size.width*x,y:size.height*y}});
}

test('actual upload, edge/Hough/line processing and threshold control',async({app,browser})=>{
 await app.open('/web/');await upload(browser);
 await browser.locator('.analysis summary').click();await browser.locator('#processBtn').click();await expect(browser.locator('#processBtn')).toBeEnabled();
 const stats=await browser.evaluate(()=>{const s=(window as any).scanner;return {edges:Array.from(s.edgeImage as number[]).filter(x=>x>0).length,max:Math.max(...s.houghAccumulator.map((r:number[])=>Math.max(...r))),peaks:s.findHoughPeaks(6).length};});
 expect(stats.edges).toBeGreaterThan(100);expect(stats.max).toBeGreaterThan(20);expect(stats.peaks).toBeGreaterThan(0);
 await browser.locator('#edgeThreshold').fill('200');await expect(browser.locator('#thresholdValue')).toHaveText('200');
 const count=await browser.evaluate(()=>Array.from((window as any).scanner.edgeImage as number[]).filter(x=>x>0).length);expect(count).toBeLessThanOrEqual(stats.edges);
 await browser.evaluate(async()=>{const c=document.createElement('canvas');c.width=160;c.height=120;c.getContext('2d')!.fillRect(10,10,100,80);const blob=await new Promise<Blob>(resolve=>c.toBlob(b=>resolve(b!),'image/png'));const transfer=new DataTransfer();transfer.items.add(new File([blob],'dropped.png',{type:'image/png'}));const box=document.querySelector('#uploadBox')!;for(const type of ['dragover','dragleave','drop'])box.dispatchEvent(new DragEvent(type,{dataTransfer:transfer,bubbles:true,cancelable:true}));});
 await expect(browser.locator('#originalCanvas')).toHaveAttribute('width','160');await expect(browser.locator('#cornerCount')).toHaveText('0/4');
 expect(await browser.evaluate(()=>(window as any).scanner.houghAccumulator===null)).toBe(true);
});

test('scaled manual corners, projective pixels, actual PNG download and reset',async({app,browser})=>{
 await app.open('/web/');await upload(browser,true);
 await corners(browser,[[.1,.1],[.9,.2],[.8,.9],[.2,.8]]);
 await expect(browser.locator('#cornerCount')).toHaveText('4/4');await expect(browser.locator('#downloadBtn')).toBeVisible();
 const value=await browser.evaluate(()=>{const s=(window as any).scanner,c=document.querySelector('#rectifiedCanvas') as HTMLCanvasElement;return {corners:s.corners,width:c.width,height:c.height,pixel:Array.from(c.getContext('2d')!.getImageData(424,549,1,1).data)};});
 for(let i=0;i<4;i++)for(const [axis,expected] of Object.entries({x:[120,1080,960,240][i],y:[90,180,810,720][i]}))expect(Math.abs(value.corners[i][axis]-expected)).toBeLessThan(5);
 expect(value.width).toBe(850);expect(value.height).toBe(1100);
 const expectedPixel=JSON.parse(execFileSync('.venv/bin/python',['-c',"import cv2,numpy as np,json,sys; p=np.array([[v['x'],v['y']] for v in json.loads(sys.argv[1])],np.float32); h=cv2.getPerspectiveTransform(np.array([[0,0],[849,0],[849,1099],[0,1099]],np.float32),p); xy=cv2.perspectiveTransform(np.array([[[424.,549.]]],np.float32),h)[0,0]; print(json.dumps([int(round(float(xy[0])))//5,int(round(float(xy[1])))//4,100]))",JSON.stringify(value.corners)],{encoding:'utf8'}));
 for(let i=0;i<3;i++)expect(Math.abs(value.pixel[i]-expectedPixel[i])).toBeLessThan(2);
 const download=await browser.waitForDownload(()=>browser.locator('#downloadBtn').click());expect(download.suggestedFilename).toBe('rectified_document.png');
 const bytes=readFileSync(download.absolutePath);expect(bytes.subarray(1,4).toString()).toBe('PNG');expect(bytes.readUInt32BE(16)).toBe(850);expect(bytes.readUInt32BE(20)).toBe(1100);
 await corners(browser,[[.3,.3]]);await expect(browser.locator('#cornerCount')).toHaveText('1/4');await expect(browser.locator('#downloadBtn')).not.toBeVisible();
 await browser.locator('#resetCorners').click();await expect(browser.locator('#cornerCount')).toHaveText('0/4');await expect(browser.locator('#downloadBtn')).not.toBeVisible();
 expect(await browser.evaluate(()=>{const c=document.querySelector('#rectifiedCanvas') as HTMLCanvasElement;return c.getContext('2d')!.getImageData(424,549,1,1).data[3];})).toBe(0);
});

test('invalid uploads and degenerate corners show truthful errors',async({app,browser})=>{
 await app.open('/web/');const folder=mkdtempSync(join(tmpdir(),'scanner-invalid-'));
 try{const file=join(folder,'invalid.txt');writeFileSync(file,'synthetic non-image');await browser.locator('#imageInput').setInputFiles(file);await expect(browser.locator('#scanStatus')).toContainText('PNG or JPG');
 const corrupt=join(folder,'corrupt.png');writeFileSync(corrupt,'not PNG');await browser.locator('#imageInput').setInputFiles(corrupt);await expect(browser.locator('#scanStatus')).toContainText('could not be decoded');
 const oversized=join(folder,'oversized.png');writeFileSync(oversized,Buffer.alloc(10*1024*1024+1));await browser.locator('#imageInput').setInputFiles(oversized);await expect(browser.locator('#scanStatus')).toContainText('10 MB');
 }finally{rmSync(folder,{recursive:true,force:true});}
 await upload(browser);await corners(browser,[[.2,.2],[.2,.2],[.2,.2],[.2,.2]]);await expect(browser.locator('#scanStatus')).toContainText('four distinct corners');await expect(browser.locator('#downloadBtn')).not.toBeVisible();
});

for(const num of [1,2])test(`example ${num} actual image processing and rectification`,async({app,browser})=>{
 await app.open('/web/');await browser.locator(`[data-example="${num}"]`).click();await expect(browser.locator('#cornerCount')).toHaveText('4/4');
 await browser.locator('.analysis summary').click();await browser.locator('#processBtn').click();await expect(browser.locator('#downloadBtn')).toBeVisible();expect(await browser.evaluate(()=>{const c=document.querySelector('#rectifiedCanvas') as HTMLCanvasElement;return Array.from(c.getContext('2d')!.getImageData(424,549,1,1).data)[3];})).toBe(255);
});

test('Python actual class/CLI geometry, plots and failure postconditions',async()=>{
 const result=JSON.parse(execFileSync('.venv/bin/python',['tests/tester-army/python_pipeline.py'],{env:{...process.env,MPLBACKEND:'Agg'},timeout:90000,encoding:'utf8'}));
 expect(result.pipeline).toBe(true);expect(result.corner_colors).toBe(4);expect(result.plots).toBe(5);expect(result.invalid_inputs).toBe(2);expect(result.failed_save).toBe(true);
});

test('375/1440 layout, light/dark/reduced motion and all visible touch buttons',async({app,browser})=>{
 await browser.setViewport({width:375,height:900});await app.open('/web/');await upload(browser);
 const bounds=await browser.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,buttons:Array.from(document.querySelectorAll('button')).filter(e=>e.checkVisibility()).map(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,l:r.left,r:r.right};})}));
 expect(bounds.overflow).toBe(false);for(const b of bounds.buttons){expect(b.w).toBeGreaterThanOrEqual(44);expect(b.h).toBeGreaterThanOrEqual(44);expect(b.l).toBeGreaterThanOrEqual(0);expect(b.r).toBeLessThanOrEqual(375);}
 await browser.locator('.analysis summary').click();await browser.locator('#processBtn').scrollIntoView();await app.screenshot('scanner-375');await browser.setViewport({width:1440,height:900});expect(await browser.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await browser.locator('#processBtn').scrollIntoView();await app.screenshot('scanner-1440');
 const media=JSON.parse(execFileSync('node',['tests/tester-army/media.mjs',app.baseUrl],{encoding:'utf8',timeout:90000}));expect(media.views).toBe(4);expect(media.dark).toBe(true);expect(media.reduced).toBe(true);
});

test('section links update the fragment, Tab starting point and history', async ({app,browser}) => {
 await browser.setViewport({width:1280,height:720});
 await app.open('/web/#demo');
 for (const id of ['features','algorithm','about']) {
  await browser.locator(`.nav-link[href="#${id}"]`).click();
  expect(await browser.evaluate(()=>location.hash)).toBe('#'+id);
 }
 await browser.keyboard.press('Tab');
 expect(await browser.evaluate(()=>document.activeElement.matches('#about a[href$="#readme"]'))).toBe(true);
 await browser.back();
 expect(await browser.evaluate(()=>location.hash)).toBe('#algorithm');
});

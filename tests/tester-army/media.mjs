import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
const output=process.env.SCANNER_MEDIA_DIR || `.e2e/media-${Date.now()}`;
function luminance(rgb){return rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);}
const browser=await chromium.launch();let views=0;let dark=false,reduced=false;
try{
 for(const width of [375,1440])for(const colorScheme of ['light','dark']){
 const context=await browser.newContext({viewport:{width,height:900},colorScheme,reducedMotion:'reduce'});const page=await context.newPage();await page.route('https://**',r=>r.abort());await page.goto(new URL('/web/',process.argv[2]).href);
 await page.locator('[data-example="1"]').click();await page.locator('#cornerCount').filter({hasText:'4/4'}).waitFor();await page.locator('.analysis summary').click();await page.locator('#processBtn').click();await page.locator('#downloadBtn').waitFor({state:'visible'});
 const result=await page.evaluate(()=>({contained:document.documentElement.scrollWidth<=innerWidth,dark:matchMedia('(prefers-color-scheme: dark)').matches,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,background:getComputedStyle(document.body).backgroundColor}));if(!result.contained)throw Error('overflow');if(colorScheme==='dark')dark=result.dark&&result.background!=='rgb(255, 255, 255)';reduced=result.reduced;
 const controls=await page.locator('button').evaluateAll(buttons=>buttons.filter(b=>b.checkVisibility()).map(b=>{const s=getComputedStyle(b),r=b.getBoundingClientRect();let background=s.backgroundColor;for(let p=b.parentElement;background==='rgba(0, 0, 0, 0)'&&p;p=p.parentElement)background=getComputedStyle(p).backgroundColor;return {text:b.textContent.trim(),color:s.color,background,left:r.left,right:r.right,width:r.width,height:r.height,opacity:s.opacity};}));
 for(const control of controls){const rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number);const a=luminance(rgb(control.color)),b=luminance(rgb(control.background));const contrast=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);if(contrast<4.5)throw Error(`${width} ${colorScheme}: ${control.text} contrast ${contrast}`);if(control.left<0||control.right>width||(width===375&&(control.width<44||control.height<44))||control.opacity==='0')throw Error(`hidden/clipped control: ${control.text}`);}
 const examples=controls.filter(c=>/Example [12]$/.test(c.text));if(examples.length!==2)throw Error('Both examples must remain visible');
 await mkdir(output,{recursive:true});await page.locator('.example-btns').scrollIntoViewIfNeeded();await page.screenshot({path:`${output}/${width}-${colorScheme}-examples.png`});await page.locator('#processBtn').scrollIntoViewIfNeeded();await page.screenshot({path:`${output}/${width}-${colorScheme}-pipeline.png`});views++;await context.close();
 }
}finally{await browser.close();}
console.log(JSON.stringify({views,dark,reduced,output}));

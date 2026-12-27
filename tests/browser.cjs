const { chromium } = require('playwright');
const { pathToFileURL } = require('url');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const root = path.resolve(__dirname,'..');
const input = pathToFileURL(path.join(root,'index.html')).href;
function stereo() {
  const rate=48000, b=Buffer.alloc(44+4*rate*2);
  b.write('RIFF');b.write('WAVEfmt ',8);b.write('data',36);
  for (const [off,n] of [[4,b.length-8],[16,16],[24,rate],[28,rate*4],[40,b.length-44]]) b.writeUInt32LE(n,off);
  for (const [off,n] of [[20,1],[22,2],[32,4],[34,16]]) b.writeUInt16LE(n,off);
  for (let i=0;i<rate*2;i++) if (i<rate*.5 || i>=rate*1.5) b.writeInt16LE(i%2?1000:-1000,46+i*4);
  return b;
}
async function test(browser,width) {
  const page=await browser.newPage({viewport:{width,height:920}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,route=>{errors.push('external request');return route.abort()});
  const get = s=>page.locator(s);
  const duration = async expected=>assert.equal(await get('#after').innerText(),expected);
  await page.goto(input);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  assert.equal(await get('#before').innerText(),'10.0s');
  await duration('7.2s');
  assert.equal(await get('.gap').count(),2);
  if (process.env.REVIEW) await page.screenshot({path:path.resolve(process.env.REVIEW,'review-'+width+'.png'),fullPage:true});
  for (const sel of ['#original','#edited','[aria-label="Preview gap 1"]','[aria-label="Preview gap 2"]']) {
    await get(sel).click();
    await page.waitForFunction(()=>!document.querySelector('audio').paused && document.querySelector('audio').currentTime>.02, undefined, {timeout:4000});
    assert.equal(await get(sel).getAttribute('aria-pressed'),'true');
    if(sel.includes('gap')) assert.ok(await get('#audio').evaluate(el=>el.currentTime)>.85);
    await get(sel).click();
    assert.equal(await get('#audio').evaluate(el=>el.paused),true);
  }
  if (width===1280) {
    await get('[aria-label="Preview gap 1"]').click();
    await page.waitForFunction(()=>document.querySelector('#audio').currentTime > 2.7 && document.querySelector('#audio').paused, undefined, {timeout:4500});
    const stoppedAt=await get('#audio').evaluate(el=>el.currentTime);
    assert.ok(stoppedAt>=2.78 && stoppedAt<=3.05);
  }
  const [dl] = await Promise.all([page.waitForEvent('download'),get('#save').click()]);
  const wav=fs.readFileSync(await dl.path());
  assert.equal(wav.readUInt32LE(40)/2/48000,7.2);
  assert.equal(wav.length,44+7.2*96000);
  await get('.gap input').first().uncheck(); await duration('8.4s');
  await get('#all').click(); await duration('10.0s');
  await get('#all').click(); await duration('7.2s');
  await get('#keep').press('ArrowRight');await duration('7.3s');
  await get('#keep').press('Home');await duration('6.8s');
  await get('#demo').click();await duration('7.2s');
  await get('#file').setInputFiles({name:'stereo.wav',mimeType:'audio/wav',buffer:stereo()});
  await get('#name').getByText('stereo.wav').waitFor({timeout:3000});
  await duration('1.2s');
  assert.equal(await get('.gap').count(),1);
  const [st] = await Promise.all([page.waitForEvent('download'),get('#save').click()]);
  const pcm=fs.readFileSync(await st.path());
  assert.equal(pcm.readUInt16LE(22),2);
  assert.equal(pcm.readUInt32LE(40)/4/48000,1.2);
  assert.equal(pcm.readInt16LE(44),0);
  assert.equal(pcm.readInt16LE(46),-1000);
  const silent=stereo();silent.fill(0,44);
  await get('#file').setInputFiles({name:'silence.wav',mimeType:'audio/wav',buffer:silent});
  await get('#name').getByText('silence.wav').waitFor({timeout:3000});
  await duration('2.0s');assert.equal(await get('.gap').count(),0);
  await get('#file').setInputFiles({name:'broken.wav',mimeType:'audio/wav',buffer:Buffer.from('no audio here')});
  await get('#notice').getByText(/Unable/).waitFor({timeout:3000});
  await duration('2.0s');
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS',width,'preview, gap choices, WAV exports, stereo, silent and invalid inputs, no external requests');
}
(async()=>{
 const b=await chromium.launch(process.env.CHROME?{channel:'chrome'}:{});
 try{for(const width of [1280,390,320])await test(b,width)}finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1});

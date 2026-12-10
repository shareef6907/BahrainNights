const {chromium,webkit,devices}=require('/Users/cheypunova/repos/BahrainNights/node_modules/playwright-core');
const OUT=process.env.HOME+'/.hermes/max/screenshots/2026-12-10/live-section';
const URL=process.argv[2];
(async()=>{
  // the DESKTOP in chromium (the engine the desktop uses)
  const cb=await chromium.launch();
  const cd=await cb.newContext({viewport:{width:1440,height:900}});
  const pd=await cd.newPage();
  await pd.goto(URL,{waitUntil:'domcontentloaded',timeout:60000});
  await pd.waitForSelector('[data-testid="live-events-section"]',{timeout:20000}).catch(()=>{});
  await pd.waitForTimeout(3000);
  await pd.screenshot({path:`${OUT}/desktop-1440-full.png`, fullPage:false});
  await pd.screenshot({path:`${OUT}/desktop-1440-fullpage.png`, fullPage:true});
  console.log('  the desktop 1440: shot');
  await cd.close(); await cb.close();

  // the TABLET and the PHONE in webkit
  const bw=await webkit.launch();
  for(const [label,dev] of [['ipad-834','iPad Pro 11'],['phone-390','iPhone 15']]){
    const c=await bw.newContext({...devices[dev]});
    const p=await c.newPage();
    await p.goto(URL,{waitUntil:'domcontentloaded',timeout:60000});
    await p.waitForSelector('[data-testid="live-events-section"]',{timeout:20000}).catch(()=>{});
    await p.waitForTimeout(3000);
    await p.screenshot({path:`${OUT}/${label}-full.png`, fullPage:false});
    // and the section itself
    const sec=await p.$('[data-testid="live-events-section"]');
    if(sec) await sec.screenshot({path:`${OUT}/${label}-section.png`});
    const st=await p.evaluate(()=>{
      const s=document.querySelector('[data-testid="live-events-section"]');
      return {theCards:s?s.querySelectorAll('[data-testid="live-event-card"]').length:0,
        theOverflow:document.documentElement.scrollWidth>window.innerWidth+1};
    });
    console.log(`  the ${label}: ${st.theCards} cards, the overflow: ${st.theOverflow}`);
    await c.close();
  }
  await bw.close();
})();

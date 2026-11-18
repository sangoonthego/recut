import { expect, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { submitProductAndVerifyProfile, readPublic, type Dto } from './product-flow';
import { installPageProfile, startTrace, stopTrace, exportProfile,
  type SaveWindow, type PageProfile, type TraceCapture } from './cs13-profile';
import type { CDPSession } from '@playwright/test';
import { installSaveFeedback, type SaveFeedbackProbe } from './cs13-feedback';

test('CS-13 real Save preflight and Excel-driven browser completion',async({page,browser})=>{
  const configPath=process.env.RECUT_CS13_CONFIG!;
  const config=JSON.parse(readFileSync(configPath,'utf8'));
  const evidence=process.env.RECUT_CS13_EVIDENCE_DIR!;
  const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.name));
  const fixture=config.suite?.data?.fixture;
  const {projectId}=await submitProductAndVerifyProfile(page,fixture?fixture.name+' '+randomUUID():undefined,fixture);
  const api='/api/v1/projects/'+projectId+'/creative-setup';
  await page.evaluate(installSaveFeedback);
  const samples:Record<string,unknown>[]=[];
  const profiling = process.env.RECUT_CS13_PROFILE === '1';
  const frameThresholds = (process.env.RECUT_CS13_FRAME_THRESHOLDS_MS ?? '50,100').split(',').map(Number);
  if (frameThresholds.some(value => !Number.isFinite(value) || value <= 0) || !frameThresholds.length)
    throw Error('Invalid diagnostic frame thresholds');
  const saveWindows: SaveWindow[] = [];
  let traceSession: CDPSession | null = null;
  let trace: TraceCapture = { events: [], unavailable: 'Trace not started' };
  let pageProfile: PageProfile | null = null;
  const finishProfile = async () => {
    if (!profiling || pageProfile) return;
    await page.waitForTimeout(250); // Bounded post-workload idle observation, excluded from Save timing.
    if (traceSession) { trace = await stopTrace(traceSession); traceSession = null; }
    pageProfile = await page.evaluate(() =>
      (window as unknown as { cs13FinishProfile: () => PageProfile }).cs13FinishProfile());
  };
  if (profiling) {
    await page.evaluate(installPageProfile);
    await page.waitForTimeout(250); // Capture pre-workload idle separately.
  }
  await page.evaluate(()=>{
    const state=window as unknown as { cs13LongTasks?:{start:number;duration:number}[];cs13Observer?:PerformanceObserver };
    if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
      state.cs13LongTasks=[];
      state.cs13Observer=new PerformanceObserver(list=>{for(const x of list.getEntries())state.cs13LongTasks!.push({start:x.startTime,duration:x.duration});});
      state.cs13Observer.observe({entryTypes:['longtask']});
    }
  });
  try{
    for(let index=0;index<config.inputs.length;index++){
      if (profiling && index === config.warmups) traceSession = await startTrace(page);
      const cta=config.inputs[index];
      await page.getByTestId('setup-cta-input').fill(cta);
      await expect(page.getByTestId('setup-save-draft')).toBeEnabled();
      await page.getByTestId('setup-save-draft').scrollIntoViewIfNeeded();
      await expect(page.getByTestId('setup-save-draft')).toBeInViewport();
      const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&new URL(r.url()).pathname===api&&r.request().postDataJSON()?.cta===cta);
      const saveId = `CS13-save-${String(index + 1).padStart(2, '0')}`;
      const ui=await page.evaluate(async({saveId, profiling, cta})=>{
        const button=document.querySelector<HTMLButtonElement>('[data-testid="setup-save-draft"]');
        if(!button||button.disabled)throw Error('Save unavailable');
        const feedback = (window as unknown as { __cs13Feedback: SaveFeedbackProbe }).__cs13Feedback;
        const existing = feedback.capture();
        const state=window as unknown as {cs13LongTasks?:{start:number;duration:number}[]};
        const t0=performance.now();let previous=t0,maxFrameGap=0,eventLag:number|undefined;
        if (profiling) performance.mark(`${saveId}-T0`, { startTime: t0 });
        setTimeout(()=>{eventLag=performance.now()-t0;},0);
        button.click(); // T0 immediately before actual browser DOM click dispatch, not navigation/fixture setup.
        return await new Promise<{t0:number;t1:number;timeOrigin:number;completionMs:number;eventLagMs:number|null;maxFrameGapMs:number;longTasks:number|null;longTaskMs:number|null}>((resolve,reject)=>{
          function check(now:number){
            maxFrameGap=Math.max(maxFrameGap,now-previous);previous=now;
            if (profiling) (window as unknown as { cs13ProfileFeedback: PageProfile['feedback'] })
              .cs13ProfileFeedback.push({ saveId, time: now, disabled: button!.disabled, label: button!.textContent ?? '' });
            const toast = feedback.visible(existing, cta);
            if(toast){
              const t1=performance.now(),long=state.cs13LongTasks?.filter(x=>x.start>=t0&&x.start<t1);
              if (profiling) performance.mark(`${saveId}-T1`, { startTime: t1 });
              resolve({t0,t1,timeOrigin:performance.timeOrigin,completionMs:t1-t0,eventLagMs:eventLag??null,maxFrameGapMs:maxFrameGap,
                longTasks:long?.length??null,longTaskMs:long?.reduce((s,x)=>s+x.duration,0)??null});return;
            }
            if(now-t0>15000){reject(Error('No fresh visible Save confirmation'));return;}
            requestAnimationFrame(check);
          }requestAnimationFrame(check);
        });
      },{saveId,profiling,cta});
      const response=await saved;await response.finished();
      const timing=response.request().timing();
      const saveWindow: SaveWindow = { id: saveId, scenario: config.scenario,
        phase: index < config.warmups ? 'warmup' : 'measured', start: ui.t0, end: ui.t1,
        apiStart: timing.startTime - ui.timeOrigin + timing.requestStart,
        apiEnd: timing.startTime - ui.timeOrigin + timing.responseEnd, result: 'FAIL' };
      if (profiling) saveWindows.push(saveWindow);
      expect(response.status()).toBe(config.expectedStatus);
      const receipt=await response.json() as Dto['CreativeSetup'];
      expect(receipt).toMatchObject({projectId,cta,status:'draft'});
      const restored=(await readPublic<Dto['CreativeSetupState']>(page,api)).setup;
      expect(restored).toMatchObject({id:receipt.id,version:receipt.version,cta,status:'draft'});
      saveWindow.result = 'PASS';
      const notifications = await page.evaluate(() => ({
        total: document.querySelectorAll('[data-sonner-toast]').length,
        save: Array.from(document.querySelectorAll('[data-sonner-toast]'))
          .filter(node => node.textContent?.startsWith('Đã lưu thiết lập creative')).length,
        toasters: document.querySelectorAll('[data-sonner-toaster]').length,
        saveEnabled: !document.querySelector<HTMLButtonElement>('[data-testid="setup-save-draft"]')!.disabled,
      })); // Post-T1 observation, excluded from Save latency.
      samples.push({index,phase:index<config.warmups?'warmup':'measured',...ui,
        apiMs:timing.responseEnd-timing.requestStart,httpStatus:response.status(),persisted:true,setupId:receipt.id,version:receipt.version,notifications});
      if(index===0)await page.screenshot({path:path.join(evidence,'functional-preflight.png')});
    }
    await finishProfile();
    expect(errors).toEqual([]);
    await page.reload();
    await expect(page.getByTestId('setup-cta-input')).toHaveValue(config.inputs.at(-1));
    await page.screenshot({path:path.join(evidence,'final-readback.png')});
  }finally{
    await finishProfile();
    if (pageProfile) exportProfile(evidence, pageProfile, saveWindows, trace, {
      browser: browser.version(), viewport: page.viewportSize(), workloadConfigSha256:
        createHash('sha256').update(readFileSync(configPath)).digest('hex'), browserErrors: errors,
      expectedMeasured: config.samples, expectedWarmups: config.warmups,
      limitations: ['Synthetic DOM Save clicks preserve previous workload; no human input delay or INP claim',
        'CDP and observers add profiling overhead; trace categories use a 16MiB bounded ring buffer',
        'Existing success toast and real matching PUT/payload/readback assertions retained'],
    }, frameThresholds);
    const measured=samples.filter(x=>x.phase==='measured');
    const metric=(key:string)=>{
      const values=measured.map(x=>Number(x[key])).sort((a,b)=>a-b);
      const q=(p:number)=>values.length?values[Math.max(0,Math.ceil(values.length*p)-1)]:null;
      return {count:values.length,mean:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)};
    };
    writeFileSync(path.join(evidence,'metrics.json'),JSON.stringify({scenario:config.scenario,businessCase:config.businessCase,
      browser:browser.version(),head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
      configSha256:createHash('sha256').update(readFileSync(configPath)).digest('hex'),
      boundaries:'Browser performance.now immediately before DOM click dispatch to first animation-frame-observed fresh visible success toast; matching PUT HTTP200 and exact CTA independently verified afterward',
      limitations:'One serial session; nearest-rank exploratory percentiles; T1 sampled per animation frame; no formal percentile SLA',
      expected:config.samples,completed:measured.length,failures:config.samples-measured.length,
      ui:metric('completionMs'),api:metric('apiMs'),errors,samples},null,2),{flag:'wx'});
  }
});

// Opt-in functional/visual QA is separate from the sustained timing workload.
if (process.env.RECUT_CS13_QA === '1') {
  test('CS-13 retained Save feedback lifecycle and responsive accessibility', async ({ page }) => {
    const evidence = process.env.RECUT_CS13_EVIDENCE_DIR!;
    const { projectId } = await submitProductAndVerifyProfile(page);
    const api = '/api/v1/projects/' + projectId + '/creative-setup';
    let writes = 0;
    page.on('request', request => {
      if (request.method() === 'PUT' && new URL(request.url()).pathname === api) writes++;
    });
    const success = page.locator('[data-sonner-toast]').filter({ hasText: 'Đã lưu thiết lập creative' });
    async function save(cta: string, notes: string) {
      await page.getByTestId('setup-cta-input').fill(cta);
      await page.getByTestId('setup-notes-input').fill(notes);
      const response = page.waitForResponse(value => value.request().method() === 'PUT'
        && new URL(value.url()).pathname === api && value.request().postDataJSON()?.notes === notes);
      const before = writes;
      await page.getByTestId('setup-save-draft').click();
      expect((await response).status()).toBe(200);
      await expect(success).toHaveCount(1);
      await expect(success).toBeVisible();
      await expect(success).toHaveAttribute('role', 'status');
      await expect(success).toHaveAttribute('aria-live', 'polite');
      await expect(page.getByTestId('setup-save-draft')).toBeEnabled();
      const restored = (await readPublic<Dto['CreativeSetupState']>(page, api)).setup;
      expect(restored).toMatchObject({ notes });
      expect(restored?.cta ?? '').toBe(cta); // The existing read model may omit optional blank CTA.
      expect(writes - before).toBe(1);
    }
    await save('', 'Blank CTA first Save');
    await page.waitForTimeout(2500);
    await save('', 'Blank CTA notes-only Save');
    await page.waitForTimeout(2000);
    await expect(success).toBeVisible(); // The second Save refreshed the default 4s lifecycle.
    const observations = [];
    for (const viewport of [{ width: 375, height: 812 }, { width: 768, height: 1024 },
      { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
      for (const dark of [false, true]) {
        await page.setViewportSize(viewport);
        await page.evaluate(value => document.documentElement.classList.toggle('dark', value), dark);
        const cta = 'CTA đã lưu an toàn ' + 'x'.repeat(180);
        const notes = `Responsive ${viewport.width} ${dark ? 'dark' : 'light'}`;
        await save(cta, notes);
        await expect(success.locator('[data-description]')).toHaveText(cta);
        const bounds = (await success.boundingBox())!;
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
        expect(await success.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: path.join(evidence, `feedback-${viewport.width}-${dark ? 'dark' : 'light'}.png`) });
        observations.push({ ...viewport, dark, bounds, singleNotification: true, persisted: true });
      }
    }
    await success.getByRole('button', { name: 'Close toast' }).click();
    await expect(success).toHaveCount(0);
    await save('CTA sau khi đóng thông báo', 'Save after dismiss');
    await page.reload();
    await expect(page.getByTestId('setup-notes-input')).toHaveValue('Save after dismiss');
    writeFileSync(path.join(evidence, 'feedback-qa.json'), JSON.stringify({ writes, observations,
      notesOnlyBlankCtaRefreshed: true, accessibleFeedback: true, dismissible: true,
      saveAfterDismiss: true, reload: true }, null, 2), { flag: 'wx' });
  });
}

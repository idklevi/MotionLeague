// Drives one headless Chrome or Firefox for a browser check, and can replace the camera module with a fixture.
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const origin=process.env.MOTIONLEAGUE_URL ?? 'http://127.0.0.1:5173', shots=process.env.MOTIONLEAGUE_SCREENSHOTS;
export const browserName=process.env.BROWSER==='firefox' ? 'firefox' : 'chrome';
const firefox=browserName==='firefox';

export async function openBrowser({fixture:source,size=[1280,800]}={}) {
  const program=firefox ? process.env.FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox'
    : process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const profile=await mkdtemp(join(tmpdir(),'motionleague-smoke-'));
  // Without the priority flags a busy computer delays the fixture's frames until the detectors reject them.
  const browser=spawn(program,firefox ? ['--headless','--no-remote','--profile',profile,'--remote-debugging-port','0','about:blank']
    : ['--headless=new','--no-first-run','--disable-dev-shm-usage','--mute-audio','--autoplay-policy=no-user-gesture-required',
      '--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows',
      '--remote-debugging-port=0','--user-data-dir='+profile,...(process.env.MOTIONLEAGUE_CHROME_ARGS?.split(' ') ?? []),'about:blank']);
  const errors=[], pending=new Map();
  let socket, id=0, tab;
  const close=async()=>{
    const gone=new Promise(resolve=>browser.once('exit',resolve));
    socket?.close();browser.kill();
    await Promise.race([gone,delay(4000)]);
    // Leftover browser helpers can hold these pipes open and keep Node running.
    browser.stdout.destroy();browser.stderr.destroy();
    await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:200}).catch(()=>{});
  };
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const request=++id, timer=setTimeout(()=>{pending.delete(request);reject(Error(method+' timed out'));},30000);
    pending.set(request,message=>{clearTimeout(timer);pending.delete(request);
      message.error ? reject(Error(message.error.message ?? message.message)) : resolve(message.result);});
    socket.send(JSON.stringify({id:request,method,params}));
  });
  /** Every expression returns JSON, which both browser protocols pass back the same way. */
  async function run(expression) {
    const code=`(async()=>JSON.stringify(await (${expression})))()`;
    if (firefox) {
      const reply=await send('script.evaluate',{expression:code,target:{context:tab},awaitPromise:true,userActivation:true});
      if (reply.type==='exception') throw Error(reply.exceptionDetails.text+' in '+expression);
      return reply.result.value===undefined ? undefined : JSON.parse(reply.result.value);
    }
    const {result,exceptionDetails}=await send('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true,userGesture:true});
    if (exceptionDetails) throw Error((exceptionDetails.exception?.description ?? exceptionDetails.text)+' in '+expression);
    return result.value===undefined ? undefined : JSON.parse(result.value);
  }
  async function until(expression,ms=30000) {
    const end=Date.now()+ms;
    while (Date.now()<end) {if (await run('!!('+expression+')')) return;await delay(40);}
    throw Error('Timed out waiting for '+expression+'\n'+await run("document.querySelector('main')?.innerText.slice(0,400)")+'\n'+errors.join('\n'));
  }
  async function navigate(path) {
    if (firefox) await send('browsingContext.navigate',{context:tab,url:origin+path,wait:'complete'});
    else await send('Page.navigate',{url:origin+path});
  }
  async function shot(name) {
    if (!shots) return;
    await mkdir(shots,{recursive:true});
    const {data}=firefox ? await send('browsingContext.captureScreenshot',{context:tab}) : await send('Page.captureScreenshot',{format:'png'});
    await writeFile(join(shots,name+'.png'),Buffer.from(data,'base64'));
  }
  try {
    const address=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('The browser did not start')),30000);
      browser.stderr.on('data',chunk=>{const found=String(chunk).match(/(?:DevTools|WebDriver BiDi) listening on ws:\/\/([^/\s]+)/);if (found) {clearTimeout(timer);resolve(found[1]);}});
    });
    socket=new WebSocket(firefox ? 'ws://'+address+'/session'
      : (await (await fetch('http://'+address+'/json/list')).json()).find(page=>page.type==='page').webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
    const body=source && (await readFile(source)).toString('base64');
    socket.addEventListener('message',event=>{
      const {id:reply,method,params}=JSON.parse(event.data);
      if (reply) pending.get(reply)?.(JSON.parse(event.data));
      if (method==='Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      if (method==='Runtime.consoleAPICalled' && params.type==='error') errors.push(params.args.map(arg=>arg.value ?? arg.description).join(' '));
      if (method==='log.entryAdded' && params.level==='error') errors.push(params.text);
      if (method==='Fetch.requestPaused') void send('Fetch.fulfillRequest',{requestId:params.requestId,responseCode:200,responseHeaders:[{name:'content-type',value:'text/javascript'}],body});
      if (method==='network.beforeRequestSent' && params.isBlocked) void send('network.provideResponse',{request:params.request.request,statusCode:200,reasonPhrase:'OK',
        headers:[{name:'content-type',value:{type:'string',value:'text/javascript'}}],body:{type:'base64',value:body}});
    });
    if (firefox) {
      await send('session.new',{capabilities:{}});
      tab=(await send('browsingContext.getTree')).contexts[0].context;
      await send('session.subscribe',{events:['log.entryAdded',...source ? ['network.beforeRequestSent'] : []]});
      await send('browsingContext.setViewport',{context:tab,viewport:{width:size[0],height:size[1]}});
      const {protocol,hostname,port}=new URL(origin);
      if (source) await send('network.addIntercept',{phases:['beforeRequestSent'],urlPatterns:[{type:'pattern',protocol:protocol.slice(0,-1),hostname,port,pathname:'/src/camera.ts'}]});
    } else {
      for (const domain of ['Runtime','Page','Network']) await send(domain+'.enable');
      await send('Emulation.setDeviceMetricsOverride',{width:size[0],height:size[1],deviceScaleFactor:1,mobile:false});
      if (source) await send('Fetch.enable',{patterns:[{urlPattern:'*/src/camera.ts*'}]});
    }
  } catch (error) {await close();throw error;}
  return {run,until,navigate,shot,close,errors};
}

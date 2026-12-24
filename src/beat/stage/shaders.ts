export const setVertex = `
attribute vec4 data; attribute vec3 extra;
uniform vec3 uPal[6]; uniform float uLevel[8];
varying vec3 vCol; varying vec3 vGlow; varying vec3 vN; varying vec3 vW; varying vec2 vM; varying float vKind; varying float vChan;
void main(){
  int slot=int(data.x+.5), lit=int(extra.x+.5), chan=int(data.z+.5);
  vCol=uPal[slot]*data.y;
  vGlow=uPal[lit]*data.w*uLevel[chan];
  vKind=extra.y; vChan=data.z; vM=uv;
  vec4 w=modelMatrix*vec4(position,1.);
  vN=normalize(mat3(modelMatrix)*normal); vW=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
export const setFragment = `
uniform vec3 uPal[6]; uniform vec3 uFog; uniform float uBeat; uniform float uPulse; uniform float uBright; uniform float uGlow; uniform float uShift; uniform float uFlip;
varying vec3 vCol; varying vec3 vGlow; varying vec3 vN; varying vec3 vW; varying vec2 vM; varying float vKind; varying float vChan;
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float line(float x,float w){float d=fwidth(x);return 1.-smoothstep(w,w+d*1.5,abs(fract(x+.5)-.5));}
void main(){
  vec3 n=normalize(vN); vec3 v=normalize(cameraPosition-vW);
  if(!gl_FrontFacing) n=-n;
  vec3 col=vCol; vec3 glow=vGlow; float spec=.25; float k=vKind;
  if(k<.5){ // panelled plate
    float seam=max(line(vM.x/1.4,.012),line(vM.y/1.4,.012));
    vec2 b=fract(vM/1.4)-.5; float bolt=1.-smoothstep(.025,.04,length(abs(b)-.42));
    col*=1.-.45*seam; col+=bolt*.10; col*=.9+.2*hash(floor(vM/1.4));
  } else if(k<1.5){ // speaker grille
    vec2 g=vM*7.; g.x+=.5*mod(floor(g.y),2.); float d=length(fract(g)-.5); float a=fwidth(g.x)*1.2;
    col*=.45+.9*smoothstep(.25-a,.32+a,d); vec2 c=mod(vM+.55,1.1)-.55; float r=length(c);
    col*=1.-.6*(smoothstep(.36,.34,r)-smoothstep(.31,.29,r)); glow*=smoothstep(.40,.37,r)-smoothstep(.35,.32,r); glow+=vGlow*.25*smoothstep(.1,.08,r);
  } else if(k<2.5){ // diagonal stripes
    float s=smoothstep(.0,.04,abs(fract((vM.x+vM.y)*.7)-.5)-.25); col=mix(col,uPal[0]*.8,s); glow*=1.-s;
  } else if(k<3.5){ // chrome
    vec3 r=reflect(-v,n); float h=r.y*.5+.5+.06*sin(r.x*7.+vW.y);
    vec3 sky=mix(uPal[1]*.5,uPal[5],smoothstep(.5,.95,h)); vec3 ground=mix(uPal[0]*.5+uPal[1]*.45,uPal[2]*.95,smoothstep(.0,.46,h));
    col=mix(ground,sky,smoothstep(.46,.52,h)); col+=uPal[3]*pow(max(0.,1.-abs(r.x-.55)),18.)*.9; col*=.8; spec=1.2;
  } else if(k<4.5){ // halftone
    vec2 g=vM*3.2; g=mat2(.707,-.707,.707,.707)*g; float d=length(fract(g)-.5); float size=.16+.24*clamp(fract(vM.y*.22),0.,1.);
    float a=fwidth(g.x); col=mix(col,uPal[0],.32*(1.-smoothstep(size-a,size+a,d)));
  } else if(k<5.5){ // concrete
    float c=hash(floor(vM*22.))*.12+hash(floor(vM*5.))*.14+.8; c-=.35*line(vM.y/1.25,.008); col*=c;
  } else if(k<6.5){ // chasing tube
    float run=fract(vM.x*.35-uBeat*.5); glow*=.35+1.3*smoothstep(.72,1.,run)+.4*smoothstep(.4,.0,run);
  } else if(k>7.5){ // mirror tiles
    vec2 t=floor(vM*vec2(26.,13.)); float r=hash(t+floor(uBeat*2.)*.13); col=mix(mix(uPal[1],uPal[2],step(.5,hash(t.yx))*.55),uPal[5],.25+.75*r)*(.7+.9*step(.82,hash(t+floor(uBeat*2.))));
    vec2 e=abs(fract(vM*vec2(26.,13.))-.5); col*=1.-.7*smoothstep(.42,.47,max(e.x,e.y)); glow=col*.35;
  }
  float key=max(0.,dot(n,normalize(vec3(-.35,.75,.62)))); float side=max(0.,dot(n,normalize(vec3(.85,.2,.25)))); float back=max(0.,dot(n,normalize(vec3(0.,.35,-1.))));
  float up=n.y*.5+.5;
  vec3 lit=col*(vec3(.16+.18*up)+key*.62*mix(uPal[5],vec3(1.),.5))*uBright;
  vec3 tint=mix(uPal[2],uPal[3],uShift);
  lit+=(col*.7+.05)*tint*(side*.75+back*.5)*uGlow;
  float rim=pow(1.-max(0.,dot(n,v)),3.); lit+=rim*tint*.34*uGlow;
  vec3 hv=normalize(v+normalize(vec3(-.35,.75,.62))); lit+=pow(max(0.,dot(n,hv)),40.)*spec*.5;
  // Light spilling up from the stage floor.
  lit+=col*tint*.55*uGlow*exp(-max(0.,vW.y)*.42)*(.6+.4*uPulse);
  vec3 outc=lit+glow;
  float fog=1.-exp(-max(0.,-vW.z-1.)*.055); outc=mix(outc,uFog,clamp(fog,0.,.82)*(1.-.65*clamp(max(glow.r,max(glow.g,glow.b)),0.,1.)));
  gl_FragColor=vec4(outc,1.);
}`;
export const hullVertex = `void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
export const hullFragment = `uniform vec3 uInk;void main(){gl_FragColor=vec4(uInk,1.);}`;

const common = `
uniform vec3 uPal[6]; uniform float uBeat; uniform float uPulse; uniform float uOpen; uniform float uLed; uniform float uShift; uniform float uBands[16]; uniform float uSeed;
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float edge(float d,float w){float a=fwidth(d)*1.2;return 1.-smoothstep(w-a,w+a,abs(d));}
float fill(float d){float a=fwidth(d)*1.2;return 1.-smoothstep(-a,a,d);}
vec3 pal(float i){i=mod(i,4.);return i<.5?uPal[2]:i<1.5?uPal[3]:i<2.5?uPal[4]:uPal[1];}
float band(float i){int k=int(clamp(i,0.,15.));for(int j=0;j<16;j++) if(j==k) return uBands[j];return 0.;}
`;
export const ledVertex = `varying vec2 vUv;varying vec3 vW;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
/** Ten animated screen graphics. PAT is fixed when the material is built, so only one is compiled. */
export const ledFragment = common+`
uniform vec2 uSize; varying vec2 vUv; varying vec3 vW;
vec3 draw(vec2 p,vec2 q){
  vec3 A=mix(uPal[2],uPal[3],uShift*.85), B=mix(uPal[3],uPal[2],uShift*.85), c=uPal[1]*.55; float t=uBeat;
#if PAT==0
  float a=atan(p.y,p.x), r=length(p)/(.7+.45*uOpen);
  for(int i=5;i>=0;i--){float f=float(i); float turn=(mod(f,2.)*2.-1.)*t*.05; float R=(.10+.17*f)*(1.+.05*uPulse); float d=r-R*(1.+.20*abs(cos(2.5*(a+turn)+f*1.1)));
    vec3 leaf=mod(f,2.)<.5?A*(.32+.11*f):uPal[1]*(.9+.3*f); c=mix(c,leaf,fill(d)); c+=uPal[4]*edge(d,.012)*(.5+.6*uPulse);}
#elif PAT==1
  for(int i=0;i<5;i++){float f=float(i); float y=.27*sin(p.x*(1.9+.35*f)+t*.4+f*1.9)+(f-2.)*.19; float w=.06+.035*sin(p.x*1.3-t*.25+f)+.03*uOpen; float d=abs(p.y-y)-w;
    float scale=step(.5,fract((p.x+.5*abs(p.y-y))*7.-t*.5)); vec3 s=mod(f,2.)<.5?A:B; c=mix(c,s*(.3+.75*scale),fill(d)); c+=uPal[5]*edge(d,.008)*.8;}
#elif PAT==2
  float v=abs(p.x)*(1.1)+p.y; float s=step(.5,fract(v*2.2-floor(t)*.25-.25*smoothstep(0.,.25,fract(t)))); c=mix(uPal[1]*.6,A,s*(.45+.55*uOpen));
  float x=min(abs(p.x-p.y),abs(p.x+p.y)); c=mix(c,B,fill(x-.10*uOpen)); c+=uPal[4]*edge(x-.10*uOpen-.03,.01)*uOpen;
#elif PAT==3
  vec2 g=vec2(24.,11.); vec2 id=floor(q*g); vec2 f=fract(q*g)-.5; float col=abs(id.x-11.5); float h=band(col*1.25)*1.15+.06; float on=step(id.y/g.y,h);
  float tile=step(max(abs(f.x),abs(f.y)),.40); vec3 bar=mix(B,A,id.y/g.y); c=mix(uPal[1]*.5,bar,on)*tile;
  float flip=step(.86-.25*uOpen,hash(id+floor(t))); c+=flip*tile*mix(A,uPal[5],.35)*(.25+.5*uPulse)*(1.-on);
#elif PAT==4
  vec2 g=p*2.1; g.x+=.5*mod(floor(g.y),2.)+.12*t; vec2 id=floor(g); float r=length(fract(g)-.5); float beat=.5+.5*cos(6.283*(t*.5+hash(id))); float R=.30+.13*uOpen*beat+.05*uPulse;
  c=mix(uPal[1],pal(id.x+id.y+floor(t*.25)),fill(r-R)); c=mix(c,uPal[5],fill(abs(r-R*.62)-.035)); c=mix(c,pal(id.x+id.y+1.+floor(t*.25)),fill(r-R*.36));
#elif PAT==5
  vec2 g=vec2(p.x*2.2+p.y*1.27,p.y*2.54); vec2 id=floor(g); vec2 f=fract(g); float up=step(1.,f.x+f.y); vec2 cell=id+up*.5; float h=mix(hash(cell+floor(t)),hash(cell+floor(t)+1.),smoothstep(.6,1.,fract(t)));
  c=mix(uPal[1]*.5,mix(A,B,hash(cell*1.7)),h*h*(.45+.75*uOpen)); float e=min(min(f.x,f.y),abs(1.-f.x-f.y)); c+=uPal[5]*edge(e,.012)*.35;
#elif PAT==6
  float row=floor(q.y*9.); float dir=mod(row,2.)*2.-1.; float x=q.x*(4.+3.*hash(vec2(row,2.)))+dir*t*(.12+.2*uOpen); float id=floor(x); float w=hash(vec2(id,row));
  float bar=step(fract(x),.35+.6*w)*step(.12,fract(q.y*9.)); c=mix(uPal[0],w>.82?uPal[4]:w>.6?B:A,bar*(.25+.75*step(.45-.3*uOpen,w)));
#elif PAT==7
  float m=abs(p.x)*.8+abs(p.y); float ring=m*3.2-t*.25; float id=floor(ring); c=mix(uPal[1]*.5,mod(id,2.)<.5?A:B,step(.18,fract(ring))*(.35+.65*uOpen)*(.6+.4*hash(vec2(id,1.))));
  c=mix(c,uPal[5],fill(m-.12-.05*uPulse));
#elif PAT==8
  vec2 g=q*vec2(20.,9.); vec2 id=floor(g); float r=length(fract(g)-.5); float wave=.5+.5*sin(id.x*.55+id.y*.9-t*1.57); c=mix(uPal[1]*.6,pal(floor(id.x/4.)+id.y+floor(t*.5)),fill(r-.16-.28*wave*(.5+.5*uOpen)));
  float sun=length(p-vec2(0.,-.55)); c=mix(c,mix(A,uPal[4],.5+.5*sin(sun*16.-t*3.14)),fill(sun-.62*uOpen)*.9);
#else
  float r=length(p-vec2(0.,-.62)); float id=floor(r*7.-t*.0); float glowr=.5+.5*sin(id*.9-t*1.57); c=mix(uPal[1]*.6,mix(A,B,mod(id,2.)),step(.22,fract(r*7.))*(.2+.8*glowr)*(.45+.55*uOpen));
  vec2 g=floor(q*vec2(64.,30.)); float tw=hash(g); c+=uPal[5]*step(.985,tw)*(.5+.5*sin(t*3.14+tw*600.));
#endif
  return c;
}
void main(){
  vec2 res=floor(uSize*4.6); vec2 cell=(floor(vUv*res)+.5)/res; vec2 p=(cell-.5)*vec2(uSize.x/uSize.y,1.)*1.0; p*=1.; vec2 q=cell;
  vec3 c=draw(vUv*0.+p,q);
  vec2 f=fract(vUv*res)-.5; float a=fwidth(vUv.x*res.x); float dotm=mix(1.-smoothstep(.40,.54,length(f)),.8,clamp(a*1.6-.25,0.,1.));
  vec2 gap=min(fract(vUv*uSize/2.),1.-fract(vUv*uSize/2.))*2.; float frame=smoothstep(.0,.03,min(gap.x,gap.y));
  float edgev=smoothstep(0.,.02,min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y)*uSize.y/uSize.x));
  c*=dotm*frame*edgev*uLed*(1.5+.45*uPulse);
  gl_FragColor=vec4(c,1.);
}`;
export const floorVertex = `varying vec3 vW;varying vec4 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vP=projectionMatrix*viewMatrix*w;gl_Position=vP;}`;
export const floorFragment = common+`
uniform sampler2D uMirror; uniform float uMirrorOn; uniform float uGlow; uniform float uBright; uniform float uBurst; uniform vec3 uFog; varying vec3 vW; varying vec4 vP;
void main(){
  vec2 p=vW.xz-vec2(0.,-3.); float t=uBeat, r=length(p), lineG=0., gloss=.55; vec3 A=mix(uPal[2],uPal[3],uShift*.85), B=mix(uPal[3],uPal[2],uShift*.85), c=uPal[0]*.55, lit=vec3(0.);
#if FLOOR==0
  vec2 g=mat2(.866,.5,-.5,.866)*p/1.7; vec2 f=abs(fract(g)-.5); float d=max(f.x,f.y); lineG=smoothstep(.47,.49,d); c*=.8+.6*hash(floor(g)); float on=step(.9-.25*uOpen,hash(floor(g)+floor(t))); lit=A*on*.55*(1.-lineG)*exp(-fract(t)*2.);
#elif FLOOR==1
  vec2 g=p*vec2(1.1,1.5); g.x+=.5*mod(floor(g.y),2.); vec2 f=fract(g)-vec2(.5,1.); float d=length(f); lineG=edge(d-.62,.03); c*=.6+.7*smoothstep(.0,.7,d); lit=A*.5*smoothstep(.5,.62,d)*step(d,.62)*(.5+.5*sin(floor(g.y)*.8-t*3.14));
#elif FLOOR==2
  float s=abs(p.x)+p.y*.6; float k=fract(s*.42); lineG=edge(k-.5,.03); c=mix(c,uPal[1]*.5,step(.5,k)); lit=B*.45*step(.5,k)*step(.5,fract(floor(s*.42)*.5+floor(t)*.5))*uOpen;
#elif FLOOR==3
  float k=r*.62-t*.5; lineG=edge(fract(k)-.5,.04)*exp(-r*.1); c*=1.2; gloss=.9; lit=mix(A,B,.5+.5*sin(r))*pow(.5+.5*cos(6.283*k),6.)*.42*exp(-r*.12);
#elif FLOOR==4
  vec2 g=floor(p/1.35); float k=mod(g.x+g.y,2.); c=mix(uPal[5]*.62,uPal[1]*.9,k); vec2 f=abs(fract(p/1.35)-.5); lineG=.0; gloss=.16; lit=pal(g.x+floor(t))*.55*(1.-k)*step(.72-.3*uOpen,hash(g+floor(t)))*exp(-fract(t)*1.5);
#elif FLOOR==5
  vec2 g=p/1.5; vec2 s=vec2(1.,1.732); vec2 a=mod(g,s)-s*.5, b=mod(g-s*.5,s)-s*.5; vec2 h=dot(a,a)<dot(b,b)?a:b; vec2 id=g-h; h=abs(h); float d=max(h.x,dot(h,normalize(s))); lineG=smoothstep(.45,.48,d); c=mix(uPal[1]*.55,c,.5+.5*hash(id)); gloss=.8; lit=mix(A,B,hash(id*1.3))*.5*step(.85-.3*uOpen,hash(id+floor(t)))*exp(-fract(t)*1.6);
#elif FLOOR==6
  float w=abs(p.x); lineG=edge(w-2.6,.05)+edge(w-2.9,.02); c*=.75+.5*hash(floor(vec2(p.x*.5,p.y*.8))); float dash=step(.5,fract(p.y*.35+t*.5)); lit=A*edge(w-2.75,.09)*(.4+dash)+B*.4*step(w,2.6)*step(.92,fract(p.y*.25+t*.25)); gloss=.7;
#elif FLOOR==7
  vec2 g=vec2(p.x+p.y*.8,p.x-p.y*.8)/1.9; vec2 f=abs(fract(g)-.5); lineG=smoothstep(.46,.49,max(f.x,f.y)); float k=mod(floor(g.x)+floor(g.y),2.); c=mix(c,uPal[1]*.6,k); lit=B*.5*k*step(.5,fract((floor(g.x)-floor(g.y)+floor(t))*.25))*uOpen; gloss=.7;
#elif FLOOR==8
  vec2 g=p/1.2; vec2 id=floor(g); vec2 f=abs(fract(g)-.5); float in1=1.-smoothstep(.42,.45,max(f.x,f.y)); float h=hash(id+floor(t)*.37); c=uPal[0]*.8; lit=pal(floor(h*3.99))*in1*(.22+.55*step(.45,h)*(.5+.5*uOpen))*(.75+.5*uPulse); gloss=.35;
#else
  float k=r*.55; lineG=edge(fract(k)-.5,.03); float a=atan(p.y,p.x); c*=1.1; lit=mix(A,B,mod(floor(k),2.))*.35*step(.5,fract(a*1.91+t*.125*(mod(floor(k),2.)*2.-1.)))*(.35+.65*uOpen); gloss=.75;
#endif
  // The beat travels outward from centre stage, and a burst sends one wide ring.
  float wave=edge(r-fract(t)*7.,.10)*(1.-fract(t))*step(-.5,t); lit+=A*wave*(.35+.8*uOpen);
  if(uBurst<4.) lit+=uPal[5]*edge(r-uBurst*6.,.3)*(1.-uBurst/4.);
  vec3 col=c*(.5+.5*exp(-r*.07))*uBright+lineG*A*(.25+.4*uGlow)*exp(-r*.05)+lit*uGlow;
  col+=mix(A,B,smoothstep(-6.,6.,p.x))*.13*uGlow*exp(-r*.16);
  if(uMirrorOn>.5){ vec2 s=vP.xy/vP.w*.5+.5; s.x+=.004*sin(vW.z*9.+t); vec3 m=vec3(0.); for(int i=0;i<5;i++){float o=(float(i)-2.)*.0045;m+=texture2D(uMirror,s+vec2(o*.6,o*1.4)).rgb;} m/=5.; float fres=.35+.65*smoothstep(2.,14.,length(cameraPosition-vW)); col+=m*gloss*fres*.62; }
  float edgeFade=smoothstep(15.,9.,abs(vW.x)); col*=.25+.75*edgeFade;
  gl_FragColor=vec4(mix(col,uFog,clamp(1.-exp(-max(0.,-vW.z-4.)*.05),0.,.6)),1.);
}`;
export const beamVertex = `attribute float shade; varying float vY; varying vec3 vCol; varying float vS; varying vec3 vN; varying vec3 vV; uniform vec3 uPal[6]; uniform float uShift;
void main(){vY=uv.y;vS=shade;float k=mod(float(gl_InstanceID),2.);vCol=mix(mix(uPal[2],uPal[3],k),mix(uPal[3],uPal[4],k),uShift);vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);vV=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}`;
export const beamFragment = `uniform float uBeams;varying float vY;varying vec3 vCol;varying float vS;varying vec3 vN;varying vec3 vV;
void main(){float soft=pow(abs(dot(normalize(vN),normalize(vV))),1.6);gl_FragColor=vec4(vCol*soft*pow(vY,1.5)*uBeams*vS*.42,1.);}`;
export const particleVertex = `attribute vec4 seed; uniform float uBeat; uniform float uBurst; uniform float uConfetti; uniform float uHaze; uniform float uSizePx; uniform float uKind; uniform vec3 uPal[6]; uniform float uSec; varying vec3 vCol; varying float vA; varying float vSpin;
void main(){
  vec3 p; float a; float size;
  if(seed.w<.4){ // drifting motes fill the air
    p=vec3((seed.x-.5)*24.,mod(seed.y*10.+uSec*(.12+seed.z*.2),10.),-8.+seed.z*13.); p.x+=sin(uSec*.4+seed.x*30.)*.6; a=(.10+.25*uHaze)*(.5+.5*sin(uSec+seed.y*40.)); size=.05+.05*seed.z; vCol=mix(uPal[2],uPal[5],seed.x);
  } else {
    float life=6.; float t=uBurst-fract(seed.x*17.)*1.6; float side=seed.x<.5?-1.:1.; float sp=.4+1.1*seed.y;
    float rise=1.-exp(-t*1.4); p=vec3(side*(8.-(seed.z*7.+1.5*sp)*rise),.4+(3.+7.5*fract(seed.y*9.+seed.z))*rise-.16*t*t*(.6+seed.z),-2.+seed.z*6.*rise); p.x+=sin(t*1.7+seed.y*20.)*.4;
    a=uConfetti*step(0.,t)*(1.-smoothstep(life*.65,life,t)); if(p.y<0.) a=0.; size=uKind<1.5?.17:.09; float k=floor(seed.y*3.99); vCol=k<.5?uPal[2]:k<1.5?uPal[3]:k<2.5?uPal[4]:uPal[5];
  }
  vA=a; vSpin=seed.x*6.3+uSec*(1.+2.*seed.y); vec4 m=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=min(46.,uSizePx*size/max(.5,-m.z));
}`;
export const particleFragment = `uniform float uKind; varying vec3 vCol; varying float vA; varying float vSpin;
void main(){ vec2 p=gl_PointCoord-.5; float c=cos(vSpin),s=sin(vSpin); p=mat2(c,-s,s,c)*p; float a;
  if(uKind<.5){p.x*=1.7;a=1.-smoothstep(.34,.42,length(p)+.2*p.y);} else if(uKind<1.5) a=step(abs(p.x),.16+.16*abs(sin(vSpin*2.)))*step(abs(p.y),.36); else if(uKind<2.5) a=1.-smoothstep(.0,.5,length(p)); else {a=max(0.,1.-9.*abs(p.x)*abs(p.y)*6.-1.8*length(p));}
  if(a*vA<.01) discard; gl_FragColor=vec4(vCol,a*vA); }`;
export const crowdVertex = `attribute vec4 seed; attribute float lamp; uniform float uBeat; uniform float uCrowd; uniform vec3 uPal[6]; varying vec3 vCol;
void main(){ vec3 p=position; float hop=abs(sin((uBeat+seed.w*.18)*3.14159)); float sway=sin(uBeat*1.5708+seed.x*.5);
  float isLamp=lamp; float up=isLamp>.5?1.:0.; p.xz+=up*vec2(sway*.22*(p.y-1.),0.); p*=.85+.3*seed.w; p+=seed.xyz; p.y+=hop*.10*uCrowd;
  float k=fract(seed.w*7.); vec3 stick=k<.5?uPal[2]:k<.8?uPal[3]:uPal[4]; float show=step(.42,seed.w);
  vCol=isLamp>1.5?stick*(.55+.8*uCrowd):isLamp>.5?uPal[0]*.35:mix(uPal[0]*.35,mix(uPal[1],uPal[2],.18)*.8,smoothstep(.55,1.15,position.y)*step(.2,normal.y));
  if(isLamp>.5) p.y-=(1.-show)*9.; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
export const crowdFragment = `varying vec3 vCol;void main(){gl_FragColor=vec4(vCol,1.);}`;
export const screenVertex = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
export const brightFragment = `uniform sampler2D uMap;varying vec2 vUv;void main(){vec3 c=texture2D(uMap,vUv).rgb;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.62,1.15,l),1.);}`;
export const blurFragment = `uniform sampler2D uMap;uniform vec2 uStep;varying vec2 vUv;void main(){vec3 c=texture2D(uMap,vUv).rgb*.227;c+=(texture2D(uMap,vUv+uStep*1.385).rgb+texture2D(uMap,vUv-uStep*1.385).rgb)*.316;c+=(texture2D(uMap,vUv+uStep*3.231).rgb+texture2D(uMap,vUv-uStep*3.231).rgb)*.0703;gl_FragColor=vec4(c,1.);}`;
export const finalFragment = `uniform sampler2D uMap;uniform sampler2D uBloom;uniform float uAmount;varying vec2 vUv;
void main(){vec3 c=texture2D(uMap,vUv).rgb+texture2D(uBloom,vUv).rgb*uAmount;vec2 p=vUv-.5;c*=1.-.55*dot(p,p)*1.6;c=c/(1.+max(vec3(0.),c-.8)*.55);gl_FragColor=vec4(c,1.);}`;

/* Three.js r128 is the vendored script Obstacle Run already ships. It has no bundled types. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Three = any;
declare global { interface Window { THREE?:Three } }
let loading:Promise<Three>|undefined;
export function loadThree():Promise<Three> {
  if (window.THREE) return Promise.resolve(window.THREE);
  return loading??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='/sprint/lib/three.min.js';
    script.onload=()=>window.THREE ? resolve(window.THREE) : reject(Error('3D library missing'));
    script.onerror=()=>{loading=undefined;script.remove();reject(Error('3D library could not load'));};
    document.head.append(script);
  });
}

/** Palette slots. Geometry stores the slot, never a colour, so a theme can be recoloured without a rebuild. */
export const BASE=0, DEEP=1, PRIMARY=2, SECONDARY=3, ACCENT=4, LIGHT=5;
/** Light channels, driven by the director each frame. */
export const STEADY=0, PULSE=1, ODD=2, EVEN=3, OPEN=4, LIFT=5, LOW=6, BREATHE=7;
/** Surface treatments in the stage shader. */
export const PLATE=0, GRILLE=1, STRIPE=2, CHROME=3, HALFTONE=4, CONCRETE=5, CHASE=6, SMOOTH=7, MIRROR=8;

export type Piece = {
  at?:[number,number,number]; turn?:[number,number,number]; scale?:[number,number,number]|number;
  slot?:number; shade?:number; kind?:number; lit?:number; glow?:number; channel?:number;
  /** Also adds the piece mirrored across the centre line. */
  both?:boolean; outline?:number; ownUv?:[number,number]; smooth?:boolean;
};

/** Bakes many primitives into one mesh plus one ink outline, so a whole structure costs two draw calls. */
export class Kit {
  private position:number[]=[]; private normal:number[]=[]; private uv:number[]=[]; private data:number[]=[]; private extra:number[]=[];
  private hull:number[]=[];
  constructor(readonly THREE:Three) {}

  add(source:Three,piece:Piece={}) {
    const {THREE}=this, {at=[0,0,0],turn=[0,0,0],scale=1,slot=BASE,shade=1,kind=PLATE,lit=slot,glow=0,channel=STEADY,outline=.035}=piece;
    const geometry=source.index ? source.toNonIndexed() : source;
    if (!piece.smooth) geometry.computeVertexNormals();
    const size=typeof scale==='number' ? [scale,scale,scale] : scale;
    const matrix=new THREE.Matrix4().compose(new THREE.Vector3(...at),new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),new THREE.Vector3(...size));
    const points=geometry.attributes.position, normals=geometry.attributes.normal, uvs=geometry.attributes.uv;
    const normalMatrix=new THREE.Matrix3().getNormalMatrix(matrix), p=new THREE.Vector3(), n=new THREE.Vector3();
    const count=points.count, pos=new Float32Array(count*3), nor=new Float32Array(count*3), uv=new Float32Array(count*2);
    for (let i=0;i<count;i++) {
      p.fromBufferAttribute(points,i);
      n.fromBufferAttribute(normals,i);
      const x=p.x*size[0], y=p.y*size[1], z=p.z*size[2], ax=Math.abs(n.x), ay=Math.abs(n.y), az=Math.abs(n.z);
      if (piece.ownUv && uvs) uv.set([uvs.getX(i)*piece.ownUv[0],uvs.getY(i)*piece.ownUv[1]],i*2);
      else uv.set(az>=ax && az>=ay ? [x,y] : ax>=ay ? [z,y] : [x,z],i*2);
      p.applyMatrix4(matrix);
      n.applyMatrix3(normalMatrix).normalize();
      pos.set([p.x,p.y,p.z],i*3);
      nor.set([n.x,n.y,n.z],i*3);
    }
    let shell:Float32Array|undefined;
    if (outline) {
      // Corners share an averaged normal, so the shell stays closed around sharp edges.
      const shared=new Map<string,number[]>(), keyOf=(i:number)=>pos[i*3].toFixed(3)+','+pos[i*3+1].toFixed(3)+','+pos[i*3+2].toFixed(3);
      for (let i=0;i<count;i++) {
        const sum=shared.get(keyOf(i)) ?? [0,0,0];
        for (let c=0;c<3;c++) sum[c]+=nor[i*3+c];
        shared.set(keyOf(i),sum);
      }
      shell=new Float32Array(count*3);
      for (let i=0;i<count;i++) {
        const sum=shared.get(keyOf(i))!, length=Math.hypot(...sum) || 1;
        for (let c=0;c<3;c++) shell[i*3+c]=pos[i*3+c]+sum[c]/length*outline*1.5;
      }
    }
    for (const mirrored of piece.both ? [false,true] : [false]) for (let t=0;t<count;t+=3) for (const k of mirrored ? [0,2,1] : [0,1,2]) {
      const i=t+k, flip=mirrored ? -1 : 1;
      this.position.push(pos[i*3]*flip,pos[i*3+1],pos[i*3+2]);
      this.normal.push(nor[i*3]*flip,nor[i*3+1],nor[i*3+2]);
      this.uv.push(uv[i*2],uv[i*2+1]);
      this.data.push(slot,shade,channel,glow);
      this.extra.push(lit,kind,0);
      if (shell) this.hull.push(shell[i*3]*flip,shell[i*3+1],shell[i*3+2]);
    }
    return this;
  }
  box(w:number,h:number,d:number,piece?:Piece) {return this.add(new this.THREE.BoxGeometry(w,h,d),piece);}
  cylinder(top:number,bottom:number,h:number,sides:number,piece?:Piece) {
    return this.add(new this.THREE.CylinderGeometry(top,bottom,h,sides),{smooth:sides>10,...piece});
  }
  ring(radius:number,tube:number,piece?:Piece,arc=Math.PI*2,sides=6,steps=48) {
    return this.add(new this.THREE.TorusGeometry(radius,tube,sides,steps,arc),{ownUv:[radius*arc,1],smooth:sides>5,...piece});
  }
  /** Extrudes a closed outline given as [x,y] pairs. */
  plate(outline:number[][],depth:number,piece?:Piece,hole?:number[][]) {
    const {THREE}=this, shape=new THREE.Shape(outline.map(([x,y])=>new THREE.Vector2(x,y)));
    if (hole) shape.holes.push(new THREE.Path(hole.map(([x,y])=>new THREE.Vector2(x,y))));
    return this.add(new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:10}),piece);
  }
  tube(points:number[][],radius:number,piece?:Piece,steps=40,sides=5) {
    const {THREE}=this, curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    return this.add(new THREE.TubeGeometry(curve,steps,radius,sides),{ownUv:[curve.getLength(),1],smooth:true,outline:0,...piece});
  }
  build(material:Three,ink:Three) {
    const {THREE}=this, group=new THREE.Group(), geometry=new THREE.BufferGeometry();
    const set=(name:string,values:number[],size:number)=>geometry.setAttribute(name,new THREE.Float32BufferAttribute(values,size));
    set('position',this.position,3);set('normal',this.normal,3);set('uv',this.uv,2);set('data',this.data,4);set('extra',this.extra,3);
    group.add(new THREE.Mesh(geometry,material));
    if (this.hull.length) {
      const shell=new THREE.BufferGeometry();
      shell.setAttribute('position',new THREE.Float32BufferAttribute(this.hull,3));
      group.add(new THREE.Mesh(shell,ink));
    }
    return group;
  }
}

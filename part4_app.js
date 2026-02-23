// Part 4: Cubemap background + reflective sphere with normal map (WebGL1)

const canvas = document.getElementById('glcanvas');
canvas.width = innerWidth; canvas.height = innerHeight;
const gl = canvas.getContext('webgl');
if (!gl) alert('WebGL not supported');

// ---------- Shaders ----------
const vs = `
attribute vec3 aPosition;
attribute vec3 aNormal;

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProjection;
uniform mat4 uMTex;
uniform int  uMode;        // 0 = background, 1 = sphere

varying vec3 vTexDir;      // base dir (normal or clip->world)
varying vec3 vWorldPos;    // world position (sphere only)
varying vec3 vWorldNormal; // world normal (sphere only)

void main() {
  if (uMode == 0) {
    // Background quad in clip space
    vec4 clip = vec4(aPosition, 1.0);
    vTexDir = (uMTex * clip).xyz; // clip -> view -> world (rotation only)
    vWorldPos = vec3(0.0);
    vWorldNormal = vec3(0.0);
    gl_Position = clip;
  } else {
    // Sphere
    vec4 wPos = uModel * vec4(aPosition, 1.0);
    vWorldPos = wPos.xyz;
    vWorldNormal = mat3(uModel) * aNormal;     // assumes uniform scale
    vTexDir = (uMTex * vec4(vWorldNormal, 0.0)).xyz;
    gl_Position = uProjection * uView * wPos;
  }
}`;

//keep the vertical flip for the cubemap lookup (lookup.y = -lookup.y)
const fs = `
precision mediump float;

varying vec3 vTexDir;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

uniform samplerCube uCube;
uniform sampler2D  uNormalMap;  // bound to texture unit 1
uniform vec3  uEyePos;
uniform int   uReflective;      // 1 = sphere reflective, 0 = background

// Rotate a vector in tangent space (v) so it aligns with the given world normal (n)
// This is the branchless, stable "rotate_to_normal" basis builder.
vec3 rotate_to_normal(vec3 n, vec3 v) {
  float sgn_nz = sign(n.z + 1e-6);
  float a = -1.0 / (1.0 + abs(n.z));
  float b = n.x * n.y * a;

  vec3 r1 = vec3(1.0 + n.x*n.x*a,       b,           -sgn_nz*n.x);
  vec3 r2 = vec3(      b,        sgn_nz*(1.0 + n.y*n.y*a),  -n.y);
  vec3 r3 = n;

  return r1 * v.x + r2 * v.y + r3 * v.z;
}

// Compute spherical UV from a world normal (y-up), matching your Worksheet 6 mapping
vec2 sphericalUV(vec3 n) {
  n = normalize(n);
  float theta = atan(n.z, n.x);                 // -pi..pi
  if (theta < 0.0) theta += 6.28318530718;      // 2*pi
  float phi = acos(clamp(n.y, -1.0, 1.0));      // 0..pi
  float u = theta / 6.28318530718;
  float v = 1.0 - (phi / 3.14159265359);        // flip v
  return vec2(u, v);
}

void main() {
  // Background just samples along vTexDir
  if (uReflective == 0) {
    vec3 dir = normalize(vTexDir);
    dir.y = -dir.y;
    gl_FragColor = textureCube(uCube, dir);
    return;
  }

  // --- Reflective sphere with bump mapping ---
  vec3 Nw = normalize(vWorldNormal);

  // Sample normal map using spherical UV from the unperturbed world normal
  vec2 uv = sphericalUV(Nw);
  // If your normal map appears flipped vertically, toggle the next line:
  // uv.y = 1.0 - uv.y;

  vec3 tspace = texture2D(uNormalMap, uv).rgb * 2.0 - 1.0; // [0,1]->[-1,1]
  // Transform tangent-space normal to world-space aligned with Nw
  vec3 Nb = normalize(rotate_to_normal(Nw, tspace));

  // View vector and reflection
  vec3 V = normalize(uEyePos - vWorldPos);
  vec3 R = reflect(-V, Nb);
  R.y = -R.y; // cubemap vertical flip (same as earlier parts)

  gl_FragColor = textureCube(uCube, R);
}`;

// ---------- Compile / link ----------
function compile(src, type){
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(s));
  }
  return s;
}
const prog = gl.createProgram();
gl.attachShader(prog, compile(vs, gl.VERTEX_SHADER));
gl.attachShader(prog, compile(fs, gl.FRAGMENT_SHADER));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);

// ---------- Sphere mesh ----------
function makeSphere(latBands=64, lonBands=64, r=1){
  const pos=[], nor=[], idx=[];
  for (let lat=0; lat<=latBands; lat++){
    const v = lat/latBands, th=v*Math.PI, st=Math.sin(th), ct=Math.cos(th);
    for (let lon=0; lon<=lonBands; lon++){
      const u = lon/lonBands, ph=u*2*Math.PI, sp=Math.sin(ph), cp=Math.cos(ph);
      const x=cp*st, y=ct, z=sp*st;
      pos.push(r*x, r*y, r*z);
      nor.push(x,y,z);
    }
  }
  const cols=lonBands+1;
  for (let lat=0; lat<latBands; lat++){
    for (let lon=0; lon<lonBands; lon++){
      const a=lat*cols+lon, b=a+cols;
      idx.push(a,b,a+1, b,b+1,a+1);
    }
  }
  return {
    positions: new Float32Array(pos),
    normals:   new Float32Array(nor),
    indices:   new Uint16Array(idx)
  };
}
const sphere = makeSphere(96,96,1);

// ---------- Buffers (sphere) ----------
const aPosition = gl.getAttribLocation(prog, 'aPosition');
const aNormal   = gl.getAttribLocation(prog, 'aNormal');

const posBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
gl.bufferData(gl.ARRAY_BUFFER, sphere.positions, gl.STATIC_DRAW);
gl.enableVertexAttribArray(aPosition);
gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);

const norBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, norBuf);
gl.bufferData(gl.ARRAY_BUFFER, sphere.normals, gl.STATIC_DRAW);
gl.enableVertexAttribArray(aNormal);
gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0);

const iBuf = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphere.indices, gl.STATIC_DRAW);

// ---------- Background quad in clip space ----------
const quad = new Float32Array([ -1,-1,0.999,  1,-1,0.999,  -1,1,0.999,   1,1,0.999 ]);
const quadBuf = gl.createBuffer();

// ---------- Uniforms ----------
const uModel       = gl.getUniformLocation(prog,'uModel');
const uView        = gl.getUniformLocation(prog,'uView');
const uProj        = gl.getUniformLocation(prog,'uProjection');
const uMTex        = gl.getUniformLocation(prog,'uMTex');
const uMode        = gl.getUniformLocation(prog,'uMode');
const uCube        = gl.getUniformLocation(prog,'uCube');
const uEyePos      = gl.getUniformLocation(prog,'uEyePos');
const uReflective  = gl.getUniformLocation(prog,'uReflective');
const uNormalMap   = gl.getUniformLocation(prog,'uNormalMap');

// ---------- Matrix helprs ----------
function identity(){ return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
function perspective(fovyDeg, aspect, near, far){
  const f = 1/Math.tan(fovyDeg*Math.PI/360), nf = 1/(near - far);
  const m = new Float32Array(16);
  m[0]=f/aspect; m[5]=f; m[10]=(far+near)*nf; m[11]=-1; m[14]=2*far*near*nf; m[15]=0;
  return m;
}
function lookAt(e,c,u){
  const zx=e[0]-c[0], zy=e[1]-c[1], zz=e[2]-c[2];
  let zl=Math.hypot(zx,zy,zz); const z0=zx/zl, z1=zy/zl, z2=zz/zl;
  let x0=u[1]*z2-u[2]*z1, x1=u[2]*z0-u[0]*z2, x2=u[0]*z1-u[1]*z0;
  let xl=Math.hypot(x0,x1,x2); x0/=xl; x1/=xl; x2/=xl;
  const y0=z1*x2-z2*x1, y1=z2*x0-z0*x2, y2=z0*x1-z1*x0;
  const m=new Float32Array(16);
  m[0]=x0; m[1]=y0; m[2]=z0; m[3]=0;
  m[4]=x1; m[5]=y1; m[6]=z1; m[7]=0;
  m[8]=x2; m[9]=y2; m[10]=z2; m[11]=0;
  m[12]=-(x0*e[0]+x1*e[1]+x2*e[2]);
  m[13]=-(y0*e[0]+y1*e[1]+y2*e[2]);
  m[14]=-(z0*e[0]+z1*e[1]+z2*e[2]); m[15]=1; return m;
}
function invert4(a){
  const m=new Float32Array(a),inv=new Float32Array(16);
  inv[0]=m[5]*m[10]*m[15]-m[5]*m[11]*m[14]-m[9]*m[6]*m[15]+m[9]*m[7]*m[14]+m[13]*m[6]*m[11]-m[13]*m[7]*m[10];
  inv[4]=-m[4]*m[10]*m[15]+m[4]*m[11]*m[14]+m[8]*m[6]*m[15]-m[8]*m[7]*m[14]-m[12]*m[6]*m[11]+m[12]*m[7]*m[10];
  inv[8]=m[4]*m[9]*m[15]-m[4]*m[11]*m[13]-m[8]*m[5]*m[15]+m[8]*m[7]*m[13]+m[12]*m[5]*m[11]-m[12]*m[7]*m[9];
  inv[12]=-m[4]*m[9]*m[14]+m[4]*m[10]*m[13]+m[8]*m[5]*m[14]-m[8]*m[6]*m[13]-m[12]*m[5]*m[10]+m[12]*m[6]*m[9];
  inv[1]=-m[1]*m[10]*m[15]+m[1]*m[11]*m[14]+m[9]*m[2]*m[15]-m[9]*m[3]*m[14]-m[13]*m[2]*m[11]+m[13]*m[3]*m[10];
  inv[5]=m[0]*m[10]*m[15]-m[0]*m[11]*m[14]-m[8]*m[2]*m[15]+m[8]*m[3]*m[14]+m[12]*m[2]*m[11]-m[12]*m[3]*m[10];
  inv[9]=-m[0]*m[9]*m[15]+m[0]*m[11]*m[13]+m[8]*m[1]*m[15]-m[8]*m[3]*m[13]-m[12]*m[1]*m[11]+m[12]*m[3]*m[9];
  inv[13]=m[0]*m[9]*m[14]-m[0]*m[10]*m[13]-m[8]*m[1]*m[14]+m[8]*m[2]*m[13]+m[12]*m[1]*m[10]-m[12]*m[2]*m[9];
  inv[2]=m[1]*m[6]*m[15]-m[1]*m[7]*m[14]-m[5]*m[2]*m[15]+m[5]*m[3]*m[14]+m[13]*m[2]*m[7]-m[13]*m[3]*m[6];
  inv[6]=-m[0]*m[6]*m[15]+m[0]*m[7]*m[14]+m[4]*m[2]*m[15]-m[4]*m[3]*m[14]-m[12]*m[2]*m[7]+m[12]*m[3]*m[6];
  inv[10]=m[0]*m[5]*m[15]-m[0]*m[7]*m[13]-m[4]*m[1]*m[15]+m[4]*m[3]*m[13]+m[12]*m[1]*m[7]-m[12]*m[3]*m[5];
  inv[14]=-m[0]*m[5]*m[14]+m[0]*m[6]*m[13]+m[4]*m[1]*m[14]-m[4]*m[2]*m[13]-m[12]*m[1]*m[6]+m[12]*m[2]*m[5];
  let det = m[0]*inv[0]+m[1]*inv[4]+m[2]*inv[8]+m[3]*inv[12];
  det = 1/det; for (let i=0;i<16;i++) inv[i]*=det; return inv;
}
function mul4(a,b){
  const o=new Float32Array(16);
  for(let i=0;i<4;i++) for(let j=0;j<4;j++){
    o[i*4+j]=a[i*4+0]*b[0*4+j]+a[i*4+1]*b[1*4+j]+a[i*4+2]*b[2*4+j]+a[i*4+3]*b[3*4+j];
  }
  return o;
}
function rot3x3From4(v){return [v[0],v[1],v[2], v[4],v[5],v[6], v[8],v[9],v[10]];}
function transpose3x3to4(r){const m=identity(); m[0]=r[0]; m[1]=r[3]; m[2]=r[6]; m[4]=r[1]; m[5]=r[4]; m[6]=r[7]; m[8]=r[2]; m[9]=r[5]; m[10]=r[8]; return m;}

// ---------- Cubemap & normal map loaderss ----------
function loadCubemap(urls, onDone){
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
  const black = new Uint8Array([0,0,0,255]);
  for (let i=0;i<6;i++)
    gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i, 0, gl.RGBA, 1,1,0, gl.RGBA, gl.UNSIGNED_BYTE, black);
  let loaded=0;
  urls.forEach((url,i)=>{
    const img=new Image(); img.crossOrigin='';
    img.onload=()=>{
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      if(++loaded===6){
        gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
        onDone(tex);
      }
    };
    img.onerror=()=>console.error('Failed to load', url);
    img.src=url;
  });
}
function loadTexture2D(url, onDone){
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1,1,0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128,128,255,255]));
  const img = new Image(); img.crossOrigin='';
  img.onload=()=>{
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); // normal maps often authored top-left origin
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    // mipmap if POT
    const pot = (n)=> (n & (n-1)) === 0;
    if (pot(img.width) && pot(img.height)) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    onDone(t);
  };
  img.onerror=()=>console.error('Failed to load', url);
  img.src=url;
}

// Face order: +X, -X, +Y, -Y, +Z, -Z
const faceUrls = [
  'textures/cm_left.png',
  'textures/cm_right.png',
  'textures/cm_top.png',
  'textures/cm_bottom.png',
  'textures/cm_back.png',
  'textures/cm_front.png'
];

// ---------- Orbit controls ----------
let yaw=0, pitch=0, radius=3;
let dragging=false, lx=0, ly=0;
canvas.addEventListener('mousedown', e=>{dragging=true; lx=e.clientX; ly=e.clientY;});
window.addEventListener('mouseup', ()=>dragging=false);
window.addEventListener('mousemove', e=>{
  if(!dragging) return;
  const dx=(e.clientX-lx)*0.01, dy=(e.clientY-ly)*0.01;
  yaw+=dx; pitch=Math.max(-Math.PI/2+0.1, Math.min(Math.PI/2-0.1, pitch+dy));
  lx=e.clientX; ly=e.clientY;
});

// ---------- Draw ----------
function start(cubeTex, normalMapTex){
  gl.clearColor(0,0,0,1);
  gl.enable(gl.DEPTH_TEST);

  function draw(){
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const eye = [
      radius*Math.cos(pitch)*Math.sin(yaw || 0.0001),
      radius*Math.sin(pitch),
      radius*Math.cos(pitch)*Math.cos(yaw || 0.0001)
    ];
    const view = lookAt(eye, [0,0,0], [0,1,0]);
    const proj = perspective(45, canvas.width/canvas.height, 0.1, 100);

    // M_tex for background: invRot(view) * invProj
    const invProj = invert4(proj);
    const R = rot3x3From4(view);
    const invRot4 = transpose3x3to4(R);
    const MtexBG = mul4(invRot4, invProj);

    // Bind textures
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.uniform1i(uCube, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, normalMapTex);
    gl.uniform1i(uNormalMap, 1);

    // --- Background ---
    gl.uniform1i(uMode, 0);
    gl.uniformMatrix4fv(uMTex, false, MtexBG);
    gl.uniform3fv(uEyePos, eye);
    gl.uniform1i(uReflective, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);
    gl.disableVertexAttribArray(aNormal);

    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    // --- Reflective sphere with bump ---
    gl.uniform1i(uMode, 1);
    gl.uniformMatrix4fv(uModel, false, identity());
    gl.uniformMatrix4fv(uView,  false, view);
    gl.uniformMatrix4fv(uProj,  false, proj);
    gl.uniformMatrix4fv(uMTex,  false, identity());
    gl.uniform3fv(uEyePos, eye);
    gl.uniform1i(uReflective, 1);

    // Rebind sphere buffers
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(aPosition);

    gl.bindBuffer(gl.ARRAY_BUFFER, norBuf);
    gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(aNormal);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuf);
    gl.drawElements(gl.TRIANGLES, sphere.indices.length, gl.UNSIGNED_SHORT, 0);

    requestAnimationFrame(draw);
  }
  draw();
}

// Load assets then start
loadCubemap(faceUrls, (cubeTex)=>{
  loadTexture2D('textures/normalmap.png', (normalMapTex)=>{
    start(cubeTex, normalMapTex);
  });
});

// Worksheet 7 – Part 2: Environment (background sky) + sphere with cubemap

const canvas = document.getElementById('glcanvas');
canvas.width = innerWidth; canvas.height = innerHeight;
const gl = canvas.getContext('webgl');
if (!gl) alert('WebGL not supported');

// ---------- Shaders ----------
const vs = `
attribute vec3 aPosition;   // sphere: object pos; background: clip-space pos
attribute vec3 aNormal;     // used only for sphere

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProjection;
uniform mat4 uMTex;         // transforms to cubemap lookup direction
uniform int  uMode;         // 0 = sphere, 1 = background

varying vec3 vDir;          // world-space direction for cubemap sampling

void main(){
  if (uMode == 0) {
    // Sphere: standard transform, dir = world normal (optionally post-multiplied by uMTex)
    vec3 wN = mat3(uModel) * aNormal;
    vDir = (uMTex * vec4(wN, 0.0)).xyz;
    gl_Position = uProjection * uView * uModel * vec4(aPosition,1.0);
  } else {
    // Background quad: aPosition already in clip space (x,y,0.999)
    vec4 clip = vec4(aPosition, 1.0);
    vDir = (uMTex * clip).xyz;   // clip -> view -> world (rot)  == M_tex
    gl_Position = clip;          // draw as-is in clip coordinates
  }
}`;

const fs = `
precision mediump float;
varying vec3 vDir;
uniform samplerCube uCube;

void main(){
  vec3 dir = normalize(vDir);
  dir.y = -dir.y;                // flip Y to match cubemap pack
  gl_FragColor = textureCube(uCube, dir);
}`;

// ---------- Compile / link ----------
function sh(src, type){ const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; }
const prog = gl.createProgram();
gl.attachShader(prog, sh(vs, gl.VERTEX_SHADER));
gl.attachShader(prog, sh(fs, gl.FRAGMENT_SHADER));
gl.linkProgram(prog);
if(!gl.getProgramParameter(prog, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);

// ---------- Sphere mesh ----------
function makeSphere(latBands=64, lonBands=64, radius=1){
  const pos=[], nor=[], idx=[];
  for(let lat=0; lat<=latBands; lat++){
    const v=lat/latBands, th=v*Math.PI, sth=Math.sin(th), cth=Math.cos(th);
    for(let lon=0; lon<=lonBands; lon++){
      const u=lon/lonBands, ph=u*2.0*Math.PI, sph=Math.sin(ph), cph=Math.cos(ph);
      const x=cph*sth, y=cth, z=sph*sth;
      pos.push(radius*x, radius*y, radius*z);
      nor.push(x,y,z);
    }
  }
  const cols=lonBands+1;
  for(let lat=0; lat<latBands; lat++){
    for(let lon=0; lon<lonBands; lon++){
      const a=lat*cols+lon, b=a+cols;
      idx.push(a,b,a+1, b,b+1,a+1);
    }
  }
  return {
    positions:new Float32Array(pos),
    normals:new Float32Array(nor),
    indices:new Uint16Array(idx)
  };
}
const sphere = makeSphere(96,96,1);

// Sphere buffers
function bindArray(attrib, data, size){
  const b=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,b);
  gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
  const loc=gl.getAttribLocation(prog, attrib);
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc,size,gl.FLOAT,false,0,0);
  return {buffer:b, loc};
}
const aPositionLoc = gl.getAttribLocation(prog,'aPosition');
const aNormalLoc   = gl.getAttribLocation(prog,'aNormal');

const posBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER,posBuf);
gl.bufferData(gl.ARRAY_BUFFER,sphere.positions,gl.STATIC_DRAW);
gl.enableVertexAttribArray(aPositionLoc);
gl.vertexAttribPointer(aPositionLoc,3,gl.FLOAT,false,0,0);

const nBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER,nBuf);
gl.bufferData(gl.ARRAY_BUFFER,sphere.normals,gl.STATIC_DRAW);
gl.enableVertexAttribArray(aNormalLoc);
gl.vertexAttribPointer(aNormalLoc,3,gl.FLOAT,false,0,0);

const iBuf = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,iBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,sphere.indices,gl.STATIC_DRAW);

// ---------- Background quad in clip space ----------
const quadClip = new Float32Array([
  -1,-1,0.999,  1,-1,0.999,  -1, 1,0.999,   1, 1,0.999
]);
const quadBuf = gl.createBuffer();

// ---------- Uniforms ----------
const uModel = gl.getUniformLocation(prog,'uModel');
const uView  = gl.getUniformLocation(prog,'uView');
const uProj  = gl.getUniformLocation(prog,'uProjection');
const uMTex  = gl.getUniformLocation(prog,'uMTex');
const uMode  = gl.getUniformLocation(prog,'uMode');
const uCube  = gl.getUniformLocation(prog,'uCube');

// ---------- Matrices ----------
function identity(){ return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
function perspective(fovyDeg, aspect, near, far){
  const f = 1.0/Math.tan(fovyDeg*Math.PI/360), nf = 1/(near - far);
  const m = new Float32Array(16);
  m[0]=f/aspect; m[5]=f; m[10]=(far+near)*nf; m[11]=-1; m[14]=(2*far*near)*nf; m[15]=0;
  return m;
}
function lookAt(eye,center,up){
  const zx=eye[0]-center[0], zy=eye[1]-center[1], zz=eye[2]-center[2];
  let zl=Math.hypot(zx,zy,zz); const z0=zx/zl, z1=zy/zl, z2=zz/zl;
  let x0=up[1]*z2-up[2]*z1, x1=up[2]*z0-up[0]*z2, x2=up[0]*z1-up[1]*z0;
  let xl=Math.hypot(x0,x1,x2); x0/=xl; x1/=xl; x2/=xl;
  const y0=z1*x2-z2*x1, y1=z2*x0-z0*x2, y2=z0*x1-z1*x0;
  const m=new Float32Array(16);
  m[0]=x0; m[1]=y0; m[2]=z0; m[3]=0;
  m[4]=x1; m[5]=y1; m[6]=z1; m[7]=0;
  m[8]=x2; m[9]=y2; m[10]=z2; m[11]=0;
  m[12]=-(x0*eye[0]+x1*eye[1]+x2*eye[2]);
  m[13]=-(y0*eye[0]+y1*eye[1]+y2*eye[2]);
  m[14]=-(z0*eye[0]+z1*eye[1]+z2*eye[2]);
  m[15]=1; return m;
}
function invert4(m){
  const a = new Float32Array(m); // copy
  const inv = new Float32Array(16);
  inv[0] =   a[5]*a[10]*a[15] - a[5]*a[11]*a[14] - a[9]*a[6]*a[15] + a[9]*a[7]*a[14] + a[13]*a[6]*a[11] - a[13]*a[7]*a[10];
  inv[4] =  -a[4]*a[10]*a[15] + a[4]*a[11]*a[14] + a[8]*a[6]*a[15] - a[8]*a[7]*a[14] - a[12]*a[6]*a[11] + a[12]*a[7]*a[10];
  inv[8] =   a[4]*a[9]*a[15]  - a[4]*a[11]*a[13] - a[8]*a[5]*a[15] + a[8]*a[7]*a[13] + a[12]*a[5]*a[11] - a[12]*a[7]*a[9];
  inv[12]=  -a[4]*a[9]*a[14]  + a[4]*a[10]*a[13] + a[8]*a[5]*a[14] - a[8]*a[6]*a[13] - a[12]*a[5]*a[10] + a[12]*a[6]*a[9];
  inv[1] =  -a[1]*a[10]*a[15] + a[1]*a[11]*a[14] + a[9]*a[2]*a[15] - a[9]*a[3]*a[14] - a[13]*a[2]*a[11] + a[13]*a[3]*a[10];
  inv[5] =   a[0]*a[10]*a[15] - a[0]*a[11]*a[14] - a[8]*a[2]*a[15] + a[8]*a[3]*a[14] + a[12]*a[2]*a[11] - a[12]*a[3]*a[10];
  inv[9] =  -a[0]*a[9]*a[15]  + a[0]*a[11]*a[13] + a[8]*a[1]*a[15] - a[8]*a[3]*a[13] - a[12]*a[1]*a[11] + a[12]*a[3]*a[9];
  inv[13]=   a[0]*a[9]*a[14]  - a[0]*a[10]*a[13] - a[8]*a[1]*a[14] + a[8]*a[2]*a[13] + a[12]*a[1]*a[10] - a[12]*a[2]*a[9];
  inv[2] =   a[1]*a[6]*a[15]  - a[1]*a[7]*a[14]  - a[5]*a[2]*a[15] + a[5]*a[3]*a[14] + a[13]*a[2]*a[7]  - a[13]*a[3]*a[6];
  inv[6] =  -a[0]*a[6]*a[15]  + a[0]*a[7]*a[14]  + a[4]*a[2]*a[15] - a[4]*a[3]*a[14] - a[12]*a[2]*a[7]  + a[12]*a[3]*a[6];
  inv[10]=   a[0]*a[5]*a[15]  - a[0]*a[7]*a[13]  - a[4]*a[1]*a[15] + a[4]*a[3]*a[13] + a[12]*a[1]*a[7]  - a[12]*a[3]*a[5];
  inv[14]=  -a[0]*a[5]*a[14]  + a[0]*a[6]*a[13]  + a[4]*a[1]*a[14] - a[4]*a[2]*a[13] - a[12]*a[1]*a[6]  + a[12]*a[2]*a[5];
  inv[3] =  -a[1]*a[6]*a[11]  + a[1]*a[7]*a[10]  + a[5]*a[2]*a[11] - a[5]*a[3]*a[10] - a[9]*a[2]*a[7]   + a[9]*a[3]*a[6];
  inv[7] =   a[0]*a[6]*a[11]  - a[0]*a[7]*a[10]  - a[4]*a[2]*a[11] + a[4]*a[3]*a[10] + a[8]*a[2]*a[7]   - a[8]*a[3]*a[6];
  inv[11]=  -a[0]*a[5]*a[11]  + a[0]*a[7]*a[9]   + a[4]*a[1]*a[11] - a[4]*a[3]*a[9]  - a[8]*a[1]*a[7]   + a[8]*a[3]*a[5];
  inv[15]=   a[0]*a[5]*a[10]  - a[0]*a[6]*a[9]   - a[4]*a[1]*a[10] + a[4]*a[2]*a[9]  + a[8]*a[1]*a[6]   - a[8]*a[2]*a[5];
  let det = a[0]*inv[0]+a[1]*inv[4]+a[2]*inv[8]+a[3]*inv[12];
  det = 1.0/det;
  for(let i=0;i<16;i++) inv[i]*=det;
  return inv;
}
function transpose3x3to4(r){ // put 3x3 rotation transpose into 4x4
  const m = identity();
  m[0]=r[0]; m[1]=r[3]; m[2]=r[6];
  m[4]=r[1]; m[5]=r[4]; m[6]=r[7];
  m[8]=r[2]; m[9]=r[5]; m[10]=r[8];
  return m;
}
function rot3x3From4(view){
  return [
    view[0], view[1], view[2],
    view[4], view[5], view[6],
    view[8], view[9], view[10],
  ];
}
function mul4(a,b){
  const o = new Float32Array(16);
  for(let i=0;i<4;i++) for(let j=0;j<4;j++){
    o[i*4+j]=a[i*4+0]*b[0*4+j]+a[i*4+1]*b[1*4+j]+a[i*4+2]*b[2*4+j]+a[i*4+3]*b[3*4+j];
  }
  return o;
}

// ---------- Cubemap loader ----------
function loadCubemap(faceInfo, onDone){
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
  const placeholder = new Uint8Array([0,0,0,255]);
  for(let i=0;i<6;i++){
    gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,placeholder);
  }
  let loaded=0;
  faceInfo.forEach((f,i)=>{
    const img=new Image();
    img.crossOrigin='';
    img.onload=()=>{
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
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
    img.onerror=()=>console.error('Failed to load', f.url);
    img.src=f.url;
  });
}

// Face order: +X, -X, +Y, -Y, +Z, -Z
const faces = [
  { target: gl.TEXTURE_CUBE_MAP_POSITIVE_X, url: 'textures/cm_left.png'   }, // +X
  { target: gl.TEXTURE_CUBE_MAP_NEGATIVE_X, url: 'textures/cm_right.png'  }, // -X
  { target: gl.TEXTURE_CUBE_MAP_POSITIVE_Y, url: 'textures/cm_top.png'    }, // +Y
  { target: gl.TEXTURE_CUBE_MAP_NEGATIVE_Y, url: 'textures/cm_bottom.png' }, // -Y
  { target: gl.TEXTURE_CUBE_MAP_POSITIVE_Z, url: 'textures/cm_back.png'   }, // +Z
  { target: gl.TEXTURE_CUBE_MAP_NEGATIVE_Z, url: 'textures/cm_front.png'  }  // -Z
];

// ---------- Controls ----------
let yaw=0, pitch=0, radius=3;
let dragging=false, lx=0, ly=0;
canvas.addEventListener('mousedown',e=>{dragging=true; lx=e.clientX; ly=e.clientY;});
window.addEventListener('mouseup',()=>dragging=false);
window.addEventListener('mousemove',e=>{
  if(!dragging) return;
  const dx=(e.clientX-lx)*0.01, dy=(e.clientY-ly)*0.01;
  yaw+=dx; pitch=Math.max(-Math.PI/2+0.1, Math.min(Math.PI/2-0.1, pitch+dy));
  lx=e.clientX; ly=e.clientY;
});

// ---------- Draw ----------
function start(cubeTex){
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
    const view = lookAt(eye,[0,0,0],[0,1,0]);
    const proj = perspective(45, canvas.width/canvas.height, 0.1, 100);

    // ---- 1) Background ----
    // M_tex = invRot(view) * invProj
    const invProj = invert4(proj);
    const R = rot3x3From4(view);                 // world->view rotation
    const invRot4 = transpose3x3to4(R);          // view->world rotation (transpose)
    const MtexBG = mul4(invRot4, invProj);

    gl.uniform1i(uMode, 1);
    gl.uniformMatrix4fv(uModel, false, identity()); // not used
    gl.uniformMatrix4fv(uView,  false, identity()); // not used
    gl.uniformMatrix4fv(uProj,  false, identity()); // not used
    gl.uniformMatrix4fv(uMTex,  false, MtexBG);

    // Bind background quad to aPosition; disable normals
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quadClip, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(aPositionLoc);
    gl.vertexAttribPointer(aPositionLoc, 3, gl.FLOAT, false, 0, 0);
    gl.disableVertexAttribArray(aNormalLoc);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.uniform1i(uCube, 0);

    gl.depthMask(false);            // don’t write depth for background
    gl.disable(gl.DEPTH_TEST);      //don’t test it
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    // ---- 2) Sphere ----
    gl.uniform1i(uMode, 0);
    gl.uniformMatrix4fv(uModel, false, identity());
    gl.uniformMatrix4fv(uView,  false, view);
    gl.uniformMatrix4fv(uProj,  false, proj);
    gl.uniformMatrix4fv(uMTex,  false, identity()); // sphere uses world normal directly

    // Rebind sphere buffers
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.enableVertexAttribArray(aPositionLoc);
    gl.vertexAttribPointer(aPositionLoc, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, nBuf);
    gl.enableVertexAttribArray(aNormalLoc);
    gl.vertexAttribPointer(aNormalLoc, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuf);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.uniform1i(uCube, 0);

    gl.drawElements(gl.TRIANGLES, sphere.indices.length, gl.UNSIGNED_SHORT, 0);

    requestAnimationFrame(draw);
  }
  draw();
}

// Kickoff
loadCubemap(faces, start);

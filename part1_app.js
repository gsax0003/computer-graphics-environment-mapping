//Part 1: Cube map on a sphere (fixed upside-down)

const canvas = document.getElementById('glcanvas');
canvas.width = innerWidth; canvas.height = innerHeight;
const gl = canvas.getContext('webgl');
if (!gl) alert('WebGL not supported');

// --- Vertex shader: output world position and world normal
const vs = `
attribute vec3 aPosition;
attribute vec3 aNormal;

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProjection;

varying vec3 vWNormal;

void main() {
  // world-space normal (assumes uniform scale)
  vWNormal = mat3(uModel) * aNormal;
  vec4 wPos = uModel * vec4(aPosition, 1.0);
  gl_Position = uProjection * uView * wPos;
}`;

// --- Fragment shader: sample cubemap by world normal (no lighting)
// Flip Y to correct packs where +Y is down
const fs = `
precision mediump float;
varying vec3 vWNormal;
uniform samplerCube uCube;

void main() {
  vec3 dir = normalize(vWNormal);
  dir.y = -dir.y;                 // <-- force fix for upside-down images
  gl_FragColor = textureCube(uCube, dir);
}`;

// Compile/link helpers
function sh(src, type){
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(s));
  }
  return s;
}
const prog = gl.createProgram();
gl.attachShader(prog, sh(vs, gl.VERTEX_SHADER));
gl.attachShader(prog, sh(fs, gl.FRAGMENT_SHADER));
gl.linkProgram(prog);
if(!gl.getProgramParameter(prog, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);

// Sphere generation
function makeSphere(latBands=64, lonBands=64, radius=1){
  const pos=[], nor=[], idx=[];
  for(let lat=0; lat<=latBands; lat++){
    const v = lat/latBands, th = v*Math.PI, sth=Math.sin(th), cth=Math.cos(th);
    for(let lon=0; lon<=lonBands; lon++){
      const u = lon/lonBands, ph=u*2.0*Math.PI, sph=Math.sin(ph), cph=Math.cos(ph);
      const x=cph*sth, y=cth, z=sph*sth;
      pos.push(radius*x, radius*y, radius*z);
      nor.push(x,y,z);
    }
  }
  const cols = lonBands+1;
  for(let lat=0; lat<latBands; lat++){
    for(let lon=0; lon<lonBands; lon++){
      const a = lat*cols + lon;
      const b = a + cols;
      idx.push(a, b, a+1, b, b+1, a+1);
    }
  }
  return {
    positions: new Float32Array(pos),
    normals:   new Float32Array(nor),
    indices:   new Uint16Array(idx)
  };
}
const sphere = makeSphere(96,96,1);

// Buffers
function bindArray(attrib, data, size){
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, attrib);
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  return b;
}
bindArray('aPosition', sphere.positions, 3);
bindArray('aNormal',   sphere.normals,   3);
const ib = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, null);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphere.indices, gl.STATIC_DRAW);

// Uniforms
const uModel = gl.getUniformLocation(prog,'uModel');
const uView  = gl.getUniformLocation(prog,'uView');
const uProj  = gl.getUniformLocation(prog,'uProjection');

// Simple mat helpers
function identity(){ return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
function perspective(fovyDeg, aspect, near, far){
  const f = 1.0/Math.tan(fovyDeg*Math.PI/360), nf = 1/(near - far);
  const m = new Float32Array(16);
  m[0]=f/aspect; m[5]=f; m[10]=(far+near)*nf; m[11]=-1; m[14]=(2*far*near)*nf; m[15]=0;
  return m;
}
function lookAt(eye,center,up){
  const zx=eye[0]-center[0], zy=eye[1]-center[1], zz=eye[2]-center[2];
  let zl = Math.hypot(zx,zy,zz); const z0=zx/zl, z1=zy/zl, z2=zz/zl;
  let x0 = up[1]*z2 - up[2]*z1, x1 = up[2]*z0 - up[0]*z2, x2 = up[0]*z1 - up[1]*z0;
  let xl = Math.hypot(x0,x1,x2); x0/=xl; x1/=xl; x2/=xl;
  const y0 = z1*x2 - z2*x1, y1 = z2*x0 - z0*x2, y2 = z0*x1 - z1*x0;
  const m = new Float32Array(16);
  m[0]=x0; m[1]=y0; m[2]=z0; m[3]=0;
  m[4]=x1; m[5]=y1; m[6]=z1; m[7]=0;
  m[8]=x2; m[9]=y2; m[10]=z2; m[11]=0;
  m[12]=-(x0*eye[0]+x1*eye[1]+x2*eye[2]);
  m[13]=-(y0*eye[0]+y1*eye[1]+y2*eye[2]);
  m[14]=-(z0*eye[0]+z1*eye[1]+z2*eye[2]);
  m[15]=1;
  return m;
}

// Orbit controls
let yaw=0, pitch=0, radius=3;
let dragging=false, lx=0, ly=0;
canvas.addEventListener('mousedown',e=>{dragging=true; lx=e.clientX; ly=e.clientY;});
window.addEventListener('mouseup',()=>dragging=false);
window.addEventListener('mousemove',e=>{
  if(!dragging) return;
  const dx=(e.clientX-lx)*0.01, dy=(e.clientY-ly)*0.01;
  yaw+=dx; pitch = Math.max(-Math.PI/2+0.1, Math.min(Math.PI/2-0.1, pitch+dy));
  lx=e.clientX; ly=e.clientY;
});

// Cubemap loader
function loadCubemap(faceInfo, onDone){
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);

  // 1x1 placeholders
  const placeholder = new Uint8Array([0,0,0,255]);
  for (let i=0;i<6;i++){
    gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA, 1,1,0, gl.RGBA, gl.UNSIGNED_BYTE, placeholder);
  }

  let loaded = 0;
  faceInfo.forEach((f, i)=>{
    const img = new Image();
    img.crossOrigin = '';
    img.onload = ()=>{
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); // cubemaps should not be flipped by pixel store
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      loaded++;
      if (loaded === 6){
        gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
        onDone(tex);
      }
    };
    img.onerror = ()=>console.error('Failed to load', f.url);
    img.src = f.url;
  });
}

// Face order (+X, -X, +Y, -Y, +Z, -Z)
// Swap top/bottom to correct "upside-down" packs.
const faces = [
  { target: gl.TEXTURE_CUBE_MAP_POSITIVE_X, url: 'textures/cm_left.png'    }, // +X
  { target: gl.TEXTURE_CUBE_MAP_NEGATIVE_X, url: 'textures/cm_right.png'   }, // -X
  { target: gl.TEXTURE_CUBE_MAP_POSITIVE_Y, url: 'textures/cm_bottom.png'  }, // +Y  (SWAPPED)
  { target: gl.TEXTURE_CUBE_MAP_NEGATIVE_Y, url: 'textures/cm_top.png'     }, // -Y  (SWAPPED)
  { target: gl.TEXTURE_CUBE_MAP_NEGATIVE_Z, url: 'textures/cm_front.png'    }, // -Z
  { target: gl.TEXTURE_CUBE_MAP_POSITIVE_Z, url: 'textures/cm_back.png'   }  // +Z
];

const uCube = gl.getUniformLocation(prog, 'uCube');

// Render
function start(tex){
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

    gl.uniformMatrix4fv(uModel, false, identity());
    gl.uniformMatrix4fv(uView,  false, view);
    gl.uniformMatrix4fv(uProj,  false, proj);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
    gl.uniform1i(uCube, 0);

    gl.drawElements(gl.TRIANGLES, sphere.indices.length, gl.UNSIGNED_SHORT, 0);
    requestAnimationFrame(draw);
  }
  draw();
}

// Start
loadCubemap(faces, start);

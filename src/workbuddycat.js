window["createCat"]=function(host,options={}){
  const root=host;
  const statusEl=document.createElement("div");
  const elementCache={};
  const element=elementName=>elementCache[elementName]||(elementCache[elementName]=document.createElement(elementName.startsWith("btn")?"button":"div"));
  const cleanupFns=[];
  const on=(eventType,handler,listenerOptions)=>{
    window.addEventListener(eventType,handler,listenerOptions),cleanupFns.push(()=>window.removeEventListener(eventType,handler,listenerOptions));};
  let destroyed=false,frameId=0,needsRender=false,quietAt=-1000000000,lastRenderAt=-1000000000,settleTimer=0,paused=false,lookedAtAt=-1000000000,spinning=false,eyeColourOverride='',keyColourOverride='',coatIndex=0,outlineOn=options.outline===true,everywhere=false;
  const mouseColour=new THREE.Color('#fbfbf3');
  const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp=(value,lo,hi)=>Math.max(lo,Math.min(hi,value));
  const mix=(a,b,t)=>a+(b-a)*t;
  const randomBetween=(lo,hi)=>lo+Math.random()*(hi-lo);
  let approachDelta=0;
  const approach=dt=>1-Math.exp(-approachDelta*dt);
  const vec3=(x,y,z)=>new THREE.Vector3(x,y,z);
  const smoothstep=(t,edge0,edge1)=>{
    const clamped=clamp((edge1-t)/(edge0-t),0,1);
    return clamped*clamped*(3-2*clamped);};
  const softLimit=(x,y,limit,out)=>{
    const distance=Math.hypot(x,y);
    if(distance<=limit){
      out[0]=x,out[1]=y;
      return out;}
    const scale=(limit+(1-limit)*(1-Math.exp(-(distance-limit)/4)))/distance;
    return out[0]=x*scale,out[1]=y*scale,out;};

  let renderer;
  try{
    renderer=new THREE[("WebGLRenderer")]({
      'antialias':true,'alpha':true});}
  catch(renderError){
    return null;}
  renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));
  root.appendChild(renderer.domElement);
  const outlineTarget=renderer.capabilities.isWebGL2&&THREE.WebGLMultisampleRenderTarget?new THREE.WebGLMultisampleRenderTarget(1,1,{
    'samples':4}):new THREE.WebGLRenderTarget(1,1);
  const outlineMaterial=new THREE.ShaderMaterial({
    'uniforms':{
      'map':{
        'value':outlineTarget["texture"]},'px':{
        'value':new THREE[("Vector2")]()},'rim':{
        'value':new THREE['Color']("#f1eee2")},'on':{
        'value':1}},'vertexShader':"varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",'fragmentShader':'uniform\x20sampler2D\x20map;\x20uniform\x20vec2\x20px;\x20uniform\x20vec3\x20rim;\x20uniform\x20float\x20on;\x20varying\x20vec2\x20v;\x20void\x20main()\x20{\x20vec4\x20c\x20=\x20texture2D(map,\x20v);\x20float\x20a\x20=\x200.0;\x20for\x20(int\x20i\x20=\x200;\x20i\x20<\x208;\x20i++)\x20{\x20float\x20k\x20=\x20float(i)\x20*\x200.7853982;\x20a\x20=\x20max(a,\x20texture2D(map,\x20v\x20+\x20vec2(cos(k),\x20sin(k))\x20*\x20px).a);\x20}\x20a\x20*=\x20on;\x20gl_FragColor\x20=\x20vec4(c.rgb\x20+\x20rim\x20*\x20a\x20*\x20(1.0\x20-\x20c.a),\x20c.a\x20+\x20a\x20*\x20(1.0\x20-\x20c.a));\x20}','depthTest':false,'depthWrite':false,'blending':THREE.NoBlending,'toneMapped':false});
  const outlineScene=new THREE.Scene();
  const outlineCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  outlineScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),outlineMaterial));
  let rimStrength=1;

  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(29,1,0.1,100);
  const eyeLookAt=vec3(0,5,10.2);
  const headAt=vec3(0,1.35,0.45);
  const query=new URLSearchParams(location.search);
  const resize=()=>{
    if(!outlineOn){
      renderer.render(scene,camera);
      return;}
    const pixelWidth=renderer.domElement.width,pixelHeight=renderer.domElement.height;
    if(outlineTarget.width!==pixelWidth||outlineTarget.height!==pixelHeight)outlineTarget.setSize(pixelWidth,pixelHeight);
    const drawWidth=rimStrength*renderer.getPixelRatio();
    outlineMaterial.uniforms.on.value=outlineOn?1:0,outlineMaterial.uniforms.px.value.set(drawWidth/pixelWidth,drawWidth/pixelHeight),renderer.setRenderTarget(outlineTarget),renderer.render(scene,camera),renderer.setRenderTarget(null),renderer.render(outlineScene,outlineCamera);};

  const flat=colour=>new THREE.MeshBasicMaterial({
    'color':colour});
  const inside=colour=>new THREE.MeshBasicMaterial({
    'color':colour,'side':THREE.BackSide});
  const outlineOf=(colour,depth)=>new THREE.MeshBasicMaterial({
    'color':colour,'polygonOffset':true,'polygonOffsetFactor':-4*depth,'polygonOffsetUnits':-4*depth});
  const partColours={
    'lid':outlineOf('#101010',3),'blush':flat("#f08f9c"),'shut':outlineOf("#8b8f86",1),'fur':flat('#101010'),'patch':flat("#101010"),'line':inside('#8b8f86'),'eye':outlineOf("#b9d36b",1),'pupil':outlineOf("#0b0b0b",2),'whisker':flat("#f4f4ee"),'whiskerOut':flat('#101010'),'stripe':outlineOf("#101010",1),'inner':flat("#101010")};
  const floorColour=flat("#e9ebb6"),wallColour=flat("#1c1d1a");
  const floor=new THREE.Mesh(new THREE.BoxGeometry(40,0.4,7),floorColour);
  floor.position.set(0,-0.2,1.2);
  scene.add(floor);
  floor.visible=false;
  const backWall=new THREE.Mesh(new THREE.BoxGeometry(40,0.05,0.05),wallColour);
  backWall.position.set(0,0,-2.3);
  scene.add(backWall);
  backWall.visible=false;
  const keyRows=[[["Backquote",1,'`'],['Digit1',1,'1'],['Digit2',1,'2'],["Digit3",1,'3'],['Digit4',1,'4'],["Digit5",1,'5'],["Digit6",1,'6'],['Digit7',1,'7'],['Digit8',1,'8'],["Digit9",1,'9'],["Digit0",1,'0'],["Minus",1,'-'],["Equal",1,'='],["Backspace",2,'backspace']],[["Tab",1.5,'⇥'],['KeyQ',1,'Q'],["KeyW",1,'W'],["KeyE",1,'E'],["KeyR",1,'R'],["KeyT",1,'T'],["KeyY",1,'Y'],["KeyU",1,'U'],["KeyI",1,'I'],["KeyO",1,'O'],["KeyP",1,'P'],["BracketLeft",1,'['],["BracketRight",1,']'],["Backslash",1.5,'\x5c']],[["CapsLock",1.75,'⇪'],["KeyA",1,'A'],["KeyS",1,'S'],["KeyD",1,'D'],["KeyF",1,'F'],['KeyG',1,'G'],["KeyH",1,'H'],["KeyJ",1,'J'],["KeyK",1,'K'],["KeyL",1,'L'],["Semicolon",1,';'],['Quote',1,'\x27'],["Enter",2.25,'⏎']],[['ShiftLeft',2.25,'⇧'],['KeyZ',1,'Z'],["KeyX",1,'X'],["KeyC",1,'C'],["KeyV",1,'V'],["KeyB",1,'B'],["KeyN",1,'N'],["KeyM",1,'M'],["Comma",1,','],["Period",1,'.'],["Slash",1,'/'],['ShiftRight',2.75,'⇧']],/Windows|Linux/["test"](navigator["userAgent"])?[["ControlLeft",1.25,"ctrl"],["MetaLeft",1.25,"win"],['AltLeft',1.25,"alt"],["Space",7.5,"space"],["AltRight",1.25,"alt"],["MetaRight",1.25,"win"],["ControlRight",1.25,"ctrl"]]:[["ControlLeft",1.25,'⌃'],['AltLeft',1.25,'⌥'],["MetaLeft",1.25,'⌘'],['Space',7.5,"space"],["MetaRight",1.25,'⌘'],["AltRight",1.25,'⌥'],["ControlRight",1.25,'⌃']]];
  const layout={
    'unit':0.18,'z0':0.92,'x0':0};
  const hoverHeight=0.2;
  const boardOffsetX=0.2825;
  const keyGroup=new THREE.Group();
  scene.add(keyGroup);
  const roundedKey=(w,h,radius,depth)=>{
    const shape=new THREE.Shape(),halfW=w/2,halfH=h/2;
    shape.moveTo(-halfW+radius,-halfH),shape.lineTo(halfW-radius,-halfH),shape.quadraticCurveTo(halfW,-halfH,halfW,-halfH+radius),shape.lineTo(halfW,halfH-radius),shape.quadraticCurveTo(halfW,halfH,halfW-radius,halfH),shape.lineTo(-halfW+radius,halfH),shape.quadraticCurveTo(-halfW,halfH,-halfW,halfH-radius),shape.lineTo(-halfW,-halfH+radius),shape.quadraticCurveTo(-halfW,-halfH,-halfW+radius,-halfH);
    const keyGeometry=new THREE.ExtrudeGeometry(shape,{
      'depth':depth,'bevelEnabled':false,'curveSegments':6});
    return keyGeometry.rotateX(-Math.PI/2),keyGeometry;};
  const board=new THREE.Mesh(roundedKey(15*layout.unit+0.2,5*layout.unit+0.2,0.11,0.1),flat("#22231f"));
  board.position.set(boardOffsetX,0,layout.z0+2.5*layout.unit);
  keyGroup.add(board);
  const palette={
    'plain':new THREE.Color("#fbfbf3"),'mod':new THREE.Color("#e3dfce"),'accent':new THREE.Color("#f2b25c")};
  const keys=[];
  const keyByCode=new Map();
  const mouseBodyColour=new THREE.Color('#fbfbf3');
  const glowColour=new THREE.Color("#b9d36b");
  const paintCap=(cap,text)=>{
    const capText=String(text||'');
    cap.ctx.clearRect(0,0,cap.pixels,96);
    cap.ctx.fillStyle="#4a473e",cap.ctx.textAlign="center",cap.ctx.textBaseline="middle";
    let capFontSize=capText.length<=1?62:capText.length<=3?40:30;
    cap.ctx.font='700 '+capFontSize+"px ui-rounded, 'SF Pro Rounded', system-ui, 'Segoe UI Symbol', sans-serif";
    while(cap.ctx.measureText(capText).width>cap.pixels*0.86&&capFontSize>14){
      capFontSize-=2,cap.ctx.font="700 "+capFontSize+"px ui-rounded, system-ui, 'Segoe UI Symbol', sans-serif";}
    cap.ctx.fillText(capText,cap.pixels/2,50);};
  const addKeyCap=(keyMesh,label,width)=>{
    const capPixels=Math.round(96*Math.max(1,width)),capCanvas=document.createElement('canvas');
    capCanvas.width=capPixels,capCanvas.height=96;
    const cap={
      'pixels':capPixels,'canvas':capCanvas,'ctx':capCanvas.getContext('2d')};
    paintCap(cap,label);
    const capTexture=new THREE.CanvasTexture(capCanvas);
    capTexture.anisotropy=4,cap.texture=capTexture;
    const capMesh=new THREE.Mesh(new THREE.PlaneGeometry(width*layout.unit-0.05,layout.unit-0.05),new THREE.MeshBasicMaterial({
      'map':capTexture,'transparent':true,'depthWrite':false}));
    capMesh.rotation.set(-Math.PI/2,0,Math.PI),capMesh.position.y=0.047,capMesh.renderOrder=2,capMesh.visible=options.capLetters===true,keyMesh.add(capMesh),keys.push(capMesh);
    return cap;};

  keyRows.forEach((rowKeys,rowIndex)=>{
    let colIndex=0;
    rowKeys.forEach(([code,width,label])=>{
      const keyX=boardOffsetX+(7.5-(colIndex+width/2))*layout.unit,keyZ=layout.z0+(4-rowIndex+0.5)*layout.unit,keyColour=code==='Enter'||code==='Backquote'?palette.accent:width>1&&code!=="Space"||/^(Alt|Meta|Control)/.test(code)?palette.mod:palette.plain,keyMesh=new THREE.Mesh(roundedKey(width*layout.unit-0.03,layout.unit-0.03,0.035,0.09),flat('#fbfbf3'));
      keyMesh.geometry.translate(0,-0.045,0),keyMesh.position.set(keyX,0.145,keyZ),keyGroup.add(keyMesh),keyByCode.set(code,{
        'code':code,'label':label,'mesh':keyMesh,'base':keyColour,'ox':keyX-boardOffsetX,'x':keyX,'z':keyZ,'down':false,'glow':0});
      keyByCode.get(code).cap=addKeyCap(keyMesh,label,width);
      colIndex+=width;});});
  const keyAnchor=vec3(-1.795+boardOffsetX,0,1.08);
  const keyRoot=new THREE.Group();
  keyRoot.position.copy(keyAnchor);
  scene.add(keyRoot);
  let pawSide='L',leanSide=1;
  function isNarrowKey(code){
    leanSide=code?-1:1,pawSide=code?'R':'L',board.position.x=boardOffsetX*leanSide,keyByCode.forEach(keyRecord=>{
      keyRecord.x=boardOffsetX*leanSide+keyRecord.ox,keyRecord.mesh.position.x=keyRecord.x;}),keyAnchor.x=(-1.795+boardOffsetX)*leanSide;}
  const rightHandKeys=new Set(["Escape",'F1','F2','F3','F4','F5',"Backquote",'Digit1','Digit2',"Digit3",'Digit4',"Digit5",'Tab',"KeyQ","KeyW","KeyE","KeyR","KeyT","CapsLock","KeyA","KeyS",'KeyD',"KeyF","KeyG","ShiftLeft",'KeyZ',"KeyX","KeyC",'KeyV',"KeyB","ControlLeft","AltLeft","MetaLeft"]);
  const pawFor=code=>rightHandKeys.has(code)?'R':'L';
  const offBoardLabel=code=>({'Escape':'esc','Home':'home','End':'end','PageUp':'pgup','PageDown':'pgdn','Insert':'ins','Delete':'del','NumLock':'num','ArrowUp':'↑','ArrowDown':'↓','ArrowLeft':'←','ArrowRight':'→'})[code]||code;
  const mouseHead=new THREE.Mesh(new THREE.SphereGeometry(0.3,24,16),flat("#fbfbf3"));
  mouseHead.scale.set(0.7,0.42,1.2);
  mouseHead.position.y=0.1;
  keyRoot.add(mouseHead);
  const mouseEar=new THREE.Mesh(mouseHead.geometry,inside('#1c1d1a'));
  mouseEar.scale.set(0.77,0.47,1.27);
  mouseEar.position.y=0.1;
  keyRoot.add(mouseEar);
  const mouseNose=new THREE.Mesh(new THREE.BoxGeometry(0.018,0.02,0.16),flat('#1c1d1a'));
  mouseNose.position.set(0,0.215,0.24);
  keyRoot.add(mouseNose);
  const wheel=new THREE.Mesh(new THREE.BoxGeometry(0.04,0.03,0.09),flat("#f2b25c"));
  wheel.position.set(0,0.222,0.16);
  keyRoot.add(wheel);
  const makeEye=isRight=>{
    const eyeMesh=new THREE.Mesh(new THREE.SphereGeometry(0.303,16,8,isRight?Math.PI/2:0,Math.PI/2,0,1.5),wheel.material);
    return eyeMesh.scale.copy(mouseHead.scale),eyeMesh.position.y=0.1,eyeMesh.visible=false,keyRoot.add(eyeMesh),eyeMesh;};
  const eyeRight=makeEye(true),eyeLeft=makeEye(false);
  const headGroup=new THREE.Group();
  headGroup.position.set(0,0,0.08);
  scene.add(headGroup);
  const spherePart=(radius,material,sx=1,sy=1,sz=1)=>{
    const mesh=new THREE.Mesh(new THREE.SphereGeometry(radius,40,28),material);
    return mesh.scale.set(sx,sy,sz),mesh;};
  const addAt=(parent,mesh,x,y,z)=>{
    return mesh.position.set(x,y,z),parent.add(mesh),mesh;};
  const spline=points=>{
    const curve=new THREE.SplineCurve(points.map(([x,y])=>new THREE.Vector2(x,y))),samples=curve.getPoints(120);
    return mapRange=>{
      let i=0;
      while(i<samples.length-2&&samples[i+1].x<mapRange)i++;
      const before=samples[i],after=samples[i+1],between=clamp((mapRange-before.x)/Math.max(0.000001,after.x-before.x),0,1);
      return before.y+(after.y-before.y)*between;}};
  const bodyLength=2.5;
  const topAt=spline([[0,0.86],[0.07,0.9],[0.3,1],[0.62,1.03],[0.95,0.93],[1.3,0.75],[1.6,0.58],[1.85,0.47],[2.02,0.41],[bodyLength,0.37]]);
  const midAt=spline([[0,0.4],[0.07,0.43],[0.3,0.5],[0.6,0.54],[0.95,0.52],[1.3,0.48],[1.6,0.46],[1.9,0.42],[2.02,0.4],[bodyLength,0.36]]);
  const bottomAt=spline([[0,-1.14],[0.07,-1.19],[0.3,-1.32],[0.6,-1.38],[0.95,-1.24],[1.3,-1],[1.6,-0.76],[1.9,-0.56],[2.02,-0.5],[bodyLength,-0.44]]);
  const halfHeight=x=>(midAt(x)-bottomAt(x))/2;
  const midLine=x=>(midAt(x)+bottomAt(x))/2;
  const bodyGroup=new THREE.Group();
  headGroup.add(bodyGroup);
  const bodyInner=new THREE.Group();
  bodyGroup.add(bodyInner);
  let neckWidth=1,shoulderWidth=1,builtFor=-1;
  const bodyMesh=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({
    'color':1052688,'side':THREE.DoubleSide}));
  bodyInner.add(bodyMesh);
  partColours.body=bodyMesh.material;
  function rebuildBody(){
    if(builtFor===neckWidth+shoulderWidth*100)return;
    builtFor=neckWidth+shoulderWidth*100,bodyMesh['geometry']["dispose"](),bodyMesh["geometry"]=new THREE[("ParametricGeometry")]((u,v,target)=>{
      const along=v*bodyLength,around=u*Math['PI']*2,neckTaper=Math["sqrt"](1-(1-Math["min"](1,along/0.12))**2),bulge=(1+(neckWidth-1)*smoothstep(1.15,1.95,along))*(1+(shoulderWidth-1)*smoothstep(0.55,1.4,along)*(1-smoothstep(1.6,2.25,along)))*(1+0.34*smoothstep(1.72,2.2,along)),shoulderTaper=1+(bulge/(1+0.34*smoothstep(1.72,2.2,along))-1)*0.3,tailTaper=1-0.8*smoothstep(2.17,2.46,along);
      target["set"](Math["cos"](around)*topAt(along)*bulge*neckTaper*tailTaper,along,midLine(along)+0.1*(1-tailTaper)+Math['sin'](around)*halfHeight(along)*shoulderTaper*neckTaper*tailTaper);},56,44);}
  const chestPatch=addAt(bodyInner,spherePart(1,partColours.patch,0.3,0.5,0.16),0,1.22,0.4);
  const frontFeet=[-1,1].map(sideSign=>{
    const footGroup=new THREE.Group();
    footGroup.position.set(sideSign*0.6,0.1,0.25),headGroup.add(footGroup);
    const footRim=addAt(footGroup,spherePart(1,partColours.line,0.216,0.118,0.325),0,-0.012,0.022),footPad=addAt(footGroup,spherePart(1,partColours.patch,0.2,0.11,0.31),0,0,0);
    return footPad.renderOrder=1,footRim.renderOrder=0,footGroup;});
  const headRadii=[0.86,0.66,0.7];
  bodyGroup.matrixAutoUpdate=false;
  const headPivot=new THREE.Group();
  headPivot.matrixAutoUpdate=false;
  bodyGroup.add(headPivot);
  const head=new THREE.Group();
  head.position.set(0,2.3,0.1);
  headPivot.add(head);
  const texSize=256;
  const makeLayer=()=>{
    const canvas=document.createElement("canvas");
    return canvas.width=canvas.height=texSize,{
      'g':canvas.getContext('2d'),'t':new THREE.CanvasTexture(canvas)};
  };
  const bodyLayer=makeLayer(),headLayer=makeLayer();
  partColours.body.map=bodyLayer.t;
  partColours.head=new THREE.MeshBasicMaterial({
    'map':headLayer.t});
  partColours.tail=flat('#101010');
  const paintSpot=(ctx,x,y,rx,ry,colour,angle=0)=>{
    ctx.fillStyle=colour;
    for(const offset of[-1,0,1]){
      ctx.beginPath(),ctx.ellipse((x+offset)*texSize,(1-y)*texSize,rx*texSize,ry*texSize,angle,0,7),ctx.fill();}};

  function drawStripes(ctx,stripeColour,fromY,fromX,toY,toX,bulge){
    ctx.fillStyle=stripeColour;
    for(const offset of[-1,0,1]){
      const ax=(fromY+offset)*texSize,ay=(1-fromX)*texSize,bx=(toY+offset)*texSize,by=(1-toX)*texSize,midX=(ax+bx)/2,midY=(ay+by)/2,run=Math.hypot(bx-ax,by-ay),normalX=-(by-ay)/run*bulge*texSize,normalY=(bx-ax)/run*bulge*texSize;
      ctx.beginPath(),ctx.moveTo(ax,ay),ctx.quadraticCurveTo(midX+normalX,midY+normalY,bx,by),ctx.quadraticCurveTo(midX-normalX*0.9,midY-normalY*0.9,ax,ay),ctx.fill();}}

  function paintTabby(coat,bodyCtx,headCtx){
    const stripeMarks=[[0.2,0.17,0.05],[0.285,0.1,0.03],[0.37,0.19,0.06],[0.455,0.12,0.035],[0.54,0.16,0.05],[0.62,0.09,0.03]];
    for(const [x,y,width]of stripeMarks){
      drawStripes(bodyCtx,coat.stripe,0.86,x+0.02,0.86+y+0.12,x-width,0.02),drawStripes(bodyCtx,coat.stripe,0.64,x+0.02,0.64-y-0.12,x-width,0.02);}
    drawStripes(bodyCtx,coat.stripe,0.75,0.12,0.75,0.7,0.02),drawStripes(headCtx,coat.stripe,0.75,0.35,0.75,0.85,0.022),drawStripes(headCtx,coat.stripe,0.68,0.45,0.62,0.72,0.016),drawStripes(headCtx,coat.stripe,0.82,0.45,0.88,0.72,0.016);}

  function paintCalico(coat,bodyCtx,headCtx){
    paintSpot(bodyCtx,0.04,0.42,0.15,0.2,coat.patchA),paintSpot(bodyCtx,0.56,0.22,0.13,0.13,coat.patchB),paintSpot(bodyCtx,0.78,0.5,0.16,0.22,coat.patchB),paintSpot(bodyCtx,0.5,0.56,0.1,0.12,coat.patchA),paintSpot(headCtx,0.11,0.7,0.13,0.24,coat.patchA,0.3),paintSpot(headCtx,0.42,0.72,0.11,0.22,coat.patchB,-0.3),paintSpot(headCtx,0.75,0.5,0.2,0.3,coat.patchB);}

  function paintPoints(coat,headCtx){
    const maskColour=new THREE.Color(coat.mask),maskRgb=Math.round(maskColour.r*255)+','+Math.round(maskColour.g*255)+','+Math.round(maskColour.b*255);
    for(const offset of[-1,0,1]){
      headCtx.save(),headCtx.translate((0.25+offset)*texSize,(1-0.465)*texSize),headCtx.scale(0.18*texSize,0.24*texSize);
      const gradient=headCtx.createRadialGradient(0,0,0,0,0,1);
      gradient.addColorStop(0,'rgba('+maskRgb+',1)'),gradient.addColorStop(0.62,'rgba('+maskRgb+',1)'),gradient.addColorStop(1,"rgba("+maskRgb+",0)"),headCtx.fillStyle=gradient,headCtx.beginPath(),headCtx.arc(0,0,1,0,7),headCtx.fill(),headCtx.restore();}}

  function paintBicolor(coat,bodyCtx,headCtx){
    const across=t=>t*texSize,down=t=>(1-t)*texSize,pointA=[[0.25,0.715],[0.17,0.715],[0.09,0.5],[0.04,0.02]],pointB=[[0.25,0.715],[0.33,0.715],[0.41,0.5],[0.46,0.02]];
    for(const ctx of[bodyCtx,headCtx]){
      ctx.save(),ctx.shadowColor=coat.patch,ctx.shadowBlur=texSize*0.03,ctx.fillStyle=coat.patch;}
    bodyCtx.beginPath(),bodyCtx.ellipse(across(0.25),down(0.28),0.15*texSize,0.38*texSize,0,0,7),bodyCtx.fill(),headCtx.beginPath(),headCtx.moveTo(across(pointA[0][0]),down(pointA[0][1])),headCtx.bezierCurveTo(across(pointA[1][0]),down(pointA[1][1]),across(pointA[2][0]),down(pointA[2][1]),across(pointA[3][0]),down(pointA[3][1])),headCtx.lineTo(across(pointB[3][0]),down(pointB[3][1])),headCtx.bezierCurveTo(across(pointB[2][0]),down(pointB[2][1]),across(pointB[1][0]),down(pointB[1][1]),across(pointB[0][0]),down(pointB[0][1])),headCtx.fill();
    for(const ctx of[bodyCtx,headCtx])ctx.restore();}

  function paintCoat(coat){
    const bodyCtx=bodyLayer.g,headCtx=headLayer.g,pattern=coat.pattern||'';
    for(const ctx of[bodyCtx,headCtx]){
      ctx.fillStyle=coat.fur,ctx.fillRect(0,0,texSize,texSize);}
    pattern.includes('tabby')&&paintTabby(coat,bodyCtx,headCtx);
    pattern.includes("calico")&&paintCalico(coat,bodyCtx,headCtx);
    if(pattern.includes("points"))paintPoints(coat,headCtx);
    if(pattern.includes("bicolor"))paintBicolor(coat,bodyCtx,headCtx);
    bodyLayer.t.needsUpdate=headLayer.t.needsUpdate=true,partColours.tail.color.set(coat.tail||coat.fur);}
  addAt(head,spherePart(1,partColours.head,headRadii[0],headRadii[1],headRadii[2]),0,0,0);
  const tongue=addAt(head,spherePart(1,new THREE.MeshBasicMaterial({
    'color':"#f08a98"}),0.06,0.085,0.04),0.02,-0.36,0.6);
  tongue.visible=false;
  const nose=addAt(head,spherePart(1,partColours.patch,0.13,0.08,0.1),0,-0.4,0.5);
  for(const part of["eye","pupil","stripe","inner"])partColours[part].side=THREE.DoubleSide;
  const headProfile=spline([[0,0.3],[0.12,0.285],[0.32,0.22],[0.48,0.13],[0.56,0.062],[0.588,0]]);
  const profileLength=0.588;
  const profileHeight=0.5;
  const headLathe=new THREE.LatheGeometry(Array.from({
    'length':29},(i,t)=>new THREE.Vector2(Math.max(0,headProfile(t/28*profileLength)),t/28*profileLength)),32);
  const headSurface=new THREE.ParametricGeometry((u,v,target)=>{
    const across=mix(0.1,0.47,v),headRadius=headProfile(across),aroundAngle=(u-0.5)*2*0.72*Math.sqrt(Math.max(0,1-v**5))*(0.72+0.28*Math.min(1,v*6));
    target.set(headRadius*Math.sin(aroundAngle),across,headRadius*Math.cos(aroundAngle)*profileHeight+0.007);},20,28);
  const eyeGroups=[-1,1].map(sideSign=>{
    const eyeSocket=new THREE.Group();
    eyeSocket.position.set(sideSign*0.46,0.3,-0.04),eyeSocket.rotation.z=-sideSign*0.24,head.add(eyeSocket),partColours.ear=partColours.ear||new THREE.MeshBasicMaterial({
      'color':1052688,'side':THREE.DoubleSide});
    const eyeShell=new THREE.Mesh(headLathe,partColours.ear);
    eyeShell.scale.z=profileHeight,eyeSocket.add(eyeShell);
    const eyeSurface=new THREE.Mesh(headSurface,partColours.inner);
    return eyeSurface.renderOrder=3,eyeSocket.add(eyeSurface),eyeSocket;});
  const eyeRings=6,eyeSegments=32;
  function eyeFur(rings,segments){
    const geometry=new THREE[("BufferGeometry")](),indices=[];
    geometry["setAttribute"]("position",new THREE[("BufferAttribute")](new Float32Array((1+eyeRings*eyeSegments)*3),3));
    for(let vertexCount=0;
    vertexCount<eyeSegments;
    vertexCount++)indices["push"](0,1+vertexCount,1+(vertexCount+1)%eyeSegments);
    for(let ring=0;
    ring<eyeRings-1;
    ring++)for(let segment=0;
    segment<eyeSegments;
    segment++){
      const a=1+ring*eyeSegments+segment,b=1+ring*eyeSegments+(segment+1)%eyeSegments,c=a+eyeSegments,d=b+eyeSegments;
      indices["push"](a,c,b,b,c,d);}
    geometry["setIndex"](indices);
    const mesh=new THREE['Mesh'](geometry,rings);
    return mesh['renderOrder']=segments,mesh["frustumCulled"]=false,head["add"](mesh),mesh;}
  const surfacePoint=(x,y,z,mixX,count,mixZ)=>{
    const onEllipsoid=1/Math["sqrt"]((x/headRadii[0])**2+(y/headRadii[1])**2+(z/headRadii[2])**2);
    x*=onEllipsoid,y*=onEllipsoid,z*=onEllipsoid;
    const termX=x/headRadii[0]**2,termY=y/headRadii[1]**2,termZ=z/headRadii[2]**2,gradient=Math["hypot"](termX,termY,termZ);
    count["setXYZ"](mixZ,x+termX/gradient*mixX,y+termY/gradient*mixX,z+termZ/gradient*mixX);};
  function layFur(mesh,x,y,reachX,reachY,rotate,depth){
    x=clamp(x,-0.78,0.78),y=clamp(y,-0.58,0.58);
    const position=mesh["geometry"]["attributes"]["position"],localZ=Math["max"](0.03,1-(x/headRadii[0])**2-(y/headRadii[1])**2),z=headRadii[2]*Math['sqrt'](localZ);
    let slopeX=1,gradX=-(x/headRadii[0]**2)/(z/headRadii[2]**2),normX=Math["hypot"](slopeX,gradX);
    slopeX/=normX,gradX/=normX;
    let slopeY=1,gradY=-(y/headRadii[1]**2)/(z/headRadii[2]**2),normY=Math["hypot"](slopeY,gradY);
    slopeY/=normY,gradY/=normY;
    const cos=Math["cos"](rotate),sin=Math["sin"](rotate);
    surfacePoint(x,y,z,depth,position,0);
    for(let spike=1;
    spike<=eyeRings;
    spike++)for(let segment=0;
    segment<eyeSegments;
    segment++){
      const angle=segment/eyeSegments*Math['PI']*2,outX=Math["cos"](angle)*reachX*spike/eyeRings,outY=Math["sin"](angle)*reachY*spike/eyeRings,spikeX=outX*cos-outY*sin,spikeY=outX*sin+outY*cos;
      surfacePoint(x+slopeX*spikeX,y+slopeY*spikeY,z+gradX*spikeX+gradY*spikeY,depth,position,1+(spike-1)*eyeSegments+segment);}
    position["needsUpdate"]=true;}
  partColours["mouth"]=outlineOf('#d8667c',2);
  const mouthPatch=eyeFur(partColours["mouth"],4);
  mouthPatch.visible=false;
  partColours.eye2=partColours.eye.clone();
  const mouthPatches=[-1,1].map(patch=>({
    's':patch,'iris':eyeFur(patch<0?partColours.eye:partColours.eye2,3),'pupil':eyeFur(partColours.pupil,4),'lid':eyeFur(partColours.lid,5),'blush':eyeFur(partColours.blush,2)}));
  const eyePatches=[-0.2,0,0.2].map(patch=>({
    'x':patch,'mesh':eyeFur(partColours.stripe,2)}));
  const whiskerTips=[];
  const buildWhiskers=()=>{
    for(const sideSign of[-1,1])for(let whiskerIndex=0;whiskerIndex<3;whiskerIndex++){
      const pivot=new THREE.Group();
      head.add(pivot);
      const whiskerCurve=new THREE.QuadraticBezierCurve3(vec3(0,0,0),vec3(sideSign*0.24,0.005,0),vec3(sideSign*0.44,-0.075,0)).getPoints(14);
      pivot.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(whiskerCurve.slice(0,7)),8,0.008,5),partColours.whisker)),pivot.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(whiskerCurve.slice(6)),10,0.008,5),partColours.whiskerOut)),whiskerTips.push({
        's':sideSign,'i':whiskerIndex,'pivot':pivot});}};
  buildWhiskers();
  const whiskerSegments=48,tailSegments=14,extraSegments=5;
  const tailRings=whiskerSegments+1+extraSegments;
  function tube(material,rings){
    const geometry=new THREE[("BufferGeometry")](),indices=[];
    geometry["setAttribute"]("position",new THREE['BufferAttribute'](new Float32Array(tailRings*tailSegments*3),3));
    for(let vertexCount=0;
    vertexCount<tailRings-1;
    vertexCount++)for(let ring=0;
    ring<tailSegments;
    ring++){
      const segment=vertexCount*tailSegments+ring,a=vertexCount*tailSegments+(ring+1)%tailSegments,b=segment+tailSegments,c=a+tailSegments;
      indices["push"](segment,a,b,a,c,b);}
    geometry['setIndex'](indices);
    const d=new THREE[("Mesh")](geometry,material);
    return d["frustumCulled"]=false,d['renderOrder']=rings,d;}
  const point=vec3(0,0,0);
  const forward=vec3(0,0,0);
  const sideA=vec3(0,0,0);
  const sideB=vec3(0,0,0);
  function shapeTube(mesh,curve,radiusAt,axis){
    const positions=mesh["geometry"]["attributes"]['position'];
    let vertex=0,straight=0;
    for(let step=0;
    step<tailRings;
    step++){
      let radius;
      if(step<=whiskerSegments){
        const along=step/whiskerSegments;
        curve["getPoint"](along,point),curve['getTangent'](along,forward),radius=radiusAt(along);
        if(step===whiskerSegments)straight=radius;}
      else{
        const bent=(step-whiskerSegments)/extraSegments*Math['PI']/2;
        curve["getPoint"](1,point),curve["getTangent"](1,forward),point["addScaledVector"](forward,straight*Math['sin'](bent)),radius=straight*Math["cos"](bent);}
      sideA["copy"](axis)['addScaledVector'](forward,-axis["dot"](forward))['normalize'](),sideB["crossVectors"](forward,sideA);
      for(let segment=0;
      segment<tailSegments;
      segment++){
        const angle=segment/tailSegments*Math['PI']*2,offsetA=Math["cos"](angle)*radius,offsetB=Math["sin"](angle)*radius;
        positions["setXYZ"](vertex++,point['x']+sideA['x']*offsetA+sideB['x']*offsetB,point['y']+sideA['y']*offsetA+sideB['y']*offsetB,point['z']+sideA['z']*offsetA+sideB['z']*offsetB);}}
    positions["needsUpdate"]=true;}
  const tailAxisX=vec3(1,0,0);
  const tailAxisZ=vec3(0,0,1);
  const tailCurve=new THREE.CatmullRomCurve3([vec3(0.3,0.36,-0.75),vec3(0.82,0.2,-0.64),vec3(1.16,0.3,-0.5),vec3(1.3,0.58,-0.42),vec3(1.46,0.8,-0.37),vec3(1.66,0.87,-0.35)],false,"catmullrom",0.5);
  const tailMesh=tube(partColours.tail,1);
  headGroup.add(tailMesh);
  let tailThickness=1;
  const setTailThickness=thickness=>{
    tailThickness=thickness,shapeTube(tailMesh,tailCurve,t=>0.16*tailThickness*(1+0.7*(1-smoothstep(0,0.16,t))**2),tailAxisZ);};
  setTailThickness(1);

  const restPoints=tailCurve.points.map(restPoint=>restPoint.clone());
  const droopPoints=[vec3(0.3,0.36,-0.75),vec3(0.84,0.15,-0.62),vec3(1.22,0.12,-0.42),vec3(1.44,0.12,-0.1),vec3(1.46,0.12,0.26),vec3(1.3,0.12,0.52)];
  let lastDown=0,lastCurl=0;
  const shapeTail=(down,curl=0)=>{
    if(Math["abs"](down-lastDown)<0.002&&Math["abs"](curl-lastCurl)<0.002)return;
    lastDown=down,lastCurl=curl;
    const eased=down*down*(3-2*down),pointCount=tailCurve['points']["length"];
    tailCurve.points.forEach((tailPoint,index)=>{
      tailPoint["lerpVectors"](restPoints[index],droopPoints[index],eased);
      const tipWeight=Math["max"](0,(index-(pointCount-3))/2);
      tailPoint['x']+=curl*0.22*tipWeight*tipWeight,tailPoint['y']+=Math['abs'](curl)*0.05*tipWeight;}),setTailThickness(tailThickness);};
  const pawRest={
    'L':vec3(-0.25,1.5,0.19),'R':vec3(0.25,1.5,0.19)};
  let legThickness=0.16,footSize=1;
  const pawPos={
    'L':vec3(-0.23,0.11,0.76),'R':vec3(0.23,0.11,0.76)};
  const pawUp={
    'L':vec3(-0.46,1.1,0.9),'R':vec3(0.46,1.1,0.9)};
  const pawSides=['L','R'];

  partColours.leg=new THREE.MeshBasicMaterial({
    'color':"#ffffff",'vertexColors':true});
  partColours.legTop=partColours.fur.clone();
  const feet={};
  const buildFeet=()=>{
    for(const sideName of['L','R']){
      const legRim=tube(partColours.line,1),legCore=tube(partColours.leg,2);
      scene.add(legRim,legCore);
      const legRoot=spherePart(1,partColours.legTop);
      scene.add(legRoot);
      const footGroup=new THREE.Group();
      scene.add(footGroup);
      const footLine=addAt(footGroup,spherePart(1,partColours.line,0.216,0.118,0.325),0,-0.012,0.022),footPad=addAt(footGroup,spherePart(1,partColours.patch,0.2,0.11,0.31),0,0,0);
      footLine.renderOrder=2,footPad.renderOrder=3,feet[sideName]={
        'side':sideName,'rim':legRim,'core':legCore,'foot':footGroup,'root':legRoot,'pos':pawPos[sideName].clone(),'to':pawPos[sideName].clone(),'from':vec3(0,0,0),'tapAt':-1000000000,'landed':true,'landedAt':-1000000000,'pending':null,'held':0,'mode':"rest"};}
    for(const sideName of['L','R'])feet[sideName].core.geometry.setAttribute("color",new THREE.BufferAttribute(new Float32Array(tailRings*tailSegments*3),3));};
  buildFeet();
  const legTopColour=new THREE[("Color")](),legBottomColour=new THREE[("Color")](),legMix=new THREE[("Color")]();
  function applyLegColours(coat){
    legTopColour["set"](coat["legTop"]||coat["fur"]),legBottomColour['set'](coat["leg"]||coat['fur']);
    const [fadeFrom,fadeTo]=coat["legFade"]||[0.5,0.5];
    partColours['legTop']["color"]["copy"](legTopColour);
    for(const sideName of['L','R']){
      const colours=feet[sideName]["core"]['geometry']["attributes"]['color'];
      let writeAt=0;
      for(let ring=0;
      ring<tailRings;
      ring++){
        const along=ring<=whiskerSegments?ring/whiskerSegments:1,fade=fadeFrom===fadeTo?along<fadeFrom?0:1:smoothstep(fadeFrom,fadeTo,along);
        legMix["copy"](legTopColour)['lerp'](legBottomColour,fade);
        for(let segment=0;
        segment<tailSegments;
        segment++)colours["setXYZ"](writeAt++,legMix['r'],legMix['g'],legMix['b']);}
      colours["needsUpdate"]=true;}}
  const scratch=vec3(0,0,0);
  const legCurve=new THREE.QuadraticBezierCurve3(vec3(0,0,0),vec3(0,0,0),vec3(0,0,0));
  let legTaper=0.03;
  const legRadius=t=>legThickness*mix(1.6,0.8,smoothstep(0,0.8,t));
  const rimRadius=t=>legRadius(t)+legTaper*smoothstep(0.3,0.6,t);
  function placeFoot(foot,target){
    const sideSign=foot["side"]==='L'?-1:1,base=scratch["copy"](foot['pos']);
    foot["foot"]["position"]["copy"](foot["pos"]),base['y']+=0.05*footSize,base['z']-=0.1*footSize;
    const dx=base['x']-target['x'],dz=base['z']-target['z'],rise=target['y']-base['y'],near=clamp(1-rise/1.25,0,1),distance=Math["hypot"](dx,dz);
    legCurve['v0']["copy"](target),legCurve['v2']["copy"](base),legCurve['v1']["set"](target['x']+dx*0.5+sideSign*(0.1*near+0.04*distance),base['y']+rise*(0.5-0.35*near)+0.16*distance,target['z']+dz*0.5+0.08+0.45*near+0.1*distance);
    const raised=smoothstep(0.6,1,distance),bodyHeight=smoothstep(0.25,0.7,foot["pos"]['y']);{
      const pad=foot["foot"]["children"][0];
      pad["position"]["set"](0,-0.012-0.024*bodyHeight,0.022*(1-bodyHeight)),pad["scale"]["set"](0.216-0.01*bodyHeight,0.118,0.325-0.01*bodyHeight);}
    legCurve['v1']['z']=mix(Math["max"](legCurve['v1']['z'],base['z']+0.32),legCurve['v1']['z'],Math["max"](raised,bodyHeight)),legTaper=mix(0.03,0.013,Math['max'](raised,bodyHeight)),shapeTube(foot["core"],legCurve,legRadius,tailAxisX),shapeTube(foot["rim"],legCurve,rimRadius,tailAxisX),foot['root']["position"]['copy'](target),foot["root"]["scale"]["setScalar"](legRadius(0)*1.02);}

  const coats=[{
    'id':"tuxedo",'name':'奶牛猫','fur':"#151515",'patch':"#f8f6ef",'line':'#8b8f86','eye':"#e2b93b",'whisker':"#f4f4ee",'stripe':"#151515",'inner':'#151515'},{
    'id':"black-green",'name':"黑猫·绿眼",'dark':true,'fur':"#101010",'patch':"#101010",'line':'#8b8f86','eye':"#b9d36b",'whisker':"#a4a79e",'whiskerOut':"#101010",'stripe':"#101010",'inner':"#101010"},{
    'id':"black-blue",'name':"黑猫·蓝眼",'dark':true,'fur':"#101010",'patch':'#101010','line':'#8b8f86','eye':"#74b9ec",'whisker':"#a4a79e",'whiskerOut':"#101010",'stripe':"#101010",'inner':"#101010"},{
    'id':"black-gold",'name':"黑猫·金眼",'dark':true,'fur':"#101010",'patch':"#101010",'line':"#8b8f86",'eye':"#eab03c",'whisker':"#a4a79e",'whiskerOut':"#101010",'stripe':"#101010",'inner':"#101010"},{
    'id':'orange','name':'橘猫','pattern':"tabby",'fur':"#e9973f",'patch':"#fbe8c9",'line':"#7a4312",'eye':"#5c8a3a",'whisker':"#fffaf0",'stripe':'#c26a1f','inner':"#e9973f"},{
    'id':"tabby",'name':"狸花猫",'pattern':"tabby",'fur':"#a08a6c",'patch':"#a08a6c",'line':'#3f3324','eye':"#8fae4a",'whisker':"#f4f0e4",'stripe':'#4d3d2b','inner':'#d9a79a'},{
    'id':"calico",'name':"三花猫",'pattern':'calico','fur':"#f8f6ef",'patch':"#f8f6ef",'patchA':"#e9973f",'patchB':'#1d1c1a','tail':"#1d1c1a",'line':"#8a8676",'eye':"#c79a2e",'whisker':"#b5b1a2",'whiskerOut':"#b5b1a2",'stripe':"#f8f6ef",'inner':"#f2b9b0"},{
    'id':'white','name':'白猫','fur':"#f8f6ef",'patch':'#f8f6ef','line':'#8a8676','eye':"#5aa9c9",'whisker':"#b5b1a2",'whiskerOut':"#b5b1a2",'stripe':'#f8f6ef','inner':'#f2b9b0'},{
    'id':'blue','name':"蓝灰猫",'fur':"#8090a0",'patch':"#8090a0",'line':"#3c4650",'eye':"#e0a63a",'whisker':"#f4f4ee",'stripe':"#667686",'inner':"#c59aa0"},{
    'id':'gray-white','name':"灰白猫",'fur':"#77808b",'patch':'#f8f6ef','line':"#3c4650",'eye':"#e0a63a",'whisker':"#f4f4ee",'stripe':"#77808b",'inner':"#c59aa0"},{
    'id':'orange-white','name':"橘白猫",'fur':'#e9973f','patch':"#fbf3e4",'line':"#7a4312",'eye':"#5c9a3a",'whisker':"#fffaf0",'stripe':"#e9973f",'inner':"#efb0a0"},{
    'id':"tortie",'name':"玳瑁猫",'pattern':"calico",'dark':true,'fur':"#24201d",'patch':"#24201d",'patchA':"#c8692c",'patchB':"#8c4d22",'tail':"#24201d",'line':'#8b8f86','eye':'#e2a83a','whisker':"#e8e4da",'whiskerOut':"#24201d",'stripe':"#24201d",'inner':"#b98a80"},{
    'id':"cream",'name':'奶油猫','pattern':"tabby",'pale':true,'fur':"#f2dcb3",'patch':'#faf0dc','line':"#9a7b52",'eye':"#c4722a",'whisker':"#b5a688",'whiskerOut':"#b5a688",'stripe':"#e2bf8a",'inner':"#eeaaa0"},{
    'id':"custom",'name':"自定义",'fur':'#151515','patch':"#f8f6ef",'line':"#8b8f86",'eye':"#e2b93b",'whisker':"#f4f4ee",'stripe':"#151515",'inner':"#151515"},{
    'id':"silver",'name':'银渐层','pale':true,'fur':"#d6dadd",'patch':"#f1f2f2",'line':"#6e767c",'eye':"#4aa868",'whisker':"#9ea6ac",'whiskerOut':"#9ea6ac",'stripe':"#d6dadd",'inner':"#e6b6b6"},{
    'id':"siamese",'name':"暹罗猫",'pattern':"points",'mask':"#2e2521",'lid':"#2e2521",'shut':"#16110f",'leg':"#2e2521",'legFade':[0.38,0.62],'fur':"#e2d6c0",'patch':"#2e2521",'line':"#4a3c30",'eye':"#8fbde8",'whisker':"#efe8dc",'whiskerOut':"#8a7b66",'stripe':"#e2d6c0",'inner':"#3a2f28",'ear':"#2e2521",'tail':"#2e2521"}];
  const wallColours=[["浅色桌面",'transparent',"#e9ebb6"],["深色桌面","#1f2226",'#454c57'],["蓝色桌面","#2f5d8a","#454c57"],["照片桌面","linear-gradient(135deg,#3b2f4a,#b8693f 55%,#e9c46a)","#454c57"]];

  partColours.shut2=partColours.shut.clone();
  function applyCoat(index){
    const coat=coats[index];
    for(const key of["fur","patch","line",'eye','whisker',"stripe","inner"])partColours[key]["color"]["set"](coat[key]);
    partColours.body.color.set("#ffffff"),partColours.ear.color.set(coat.ear||coat.fur),partColours.eye2.color.set(coat.eye2||coat.eye),paintCoat(coat),partColours.lid.color.set(coat.lid||coat.fur),applyLegColours(coat),whiskerTips.forEach(whisker=>whisker.pivot.scale.setScalar(0.78));{
      const pale=!!coat["pale"]||coat["fur"]==='#f8f6ef',rimColour=pale?"#b5b1a2":"#f1eee2",rimAmount=pale?0.7:1;
      outlineMaterial['uniforms']["rim"]["value"]['set'](rimColour),rimStrength=rimAmount,zzzEl["style"]["setProperty"]("--wb-zzz-rim",rimColour),zzzEl["style"]["setProperty"]("--wb-zzz-rim-strength",rimAmount);}
    partColours.shut.color.set(coat.shut||coat.eye),partColours.shut2.color.set(coat.shut||coat.eye2||coat.eye),partColours.whiskerOut.color.set(coat.whiskerOut||coat.line),nose.visible=false,chestPatch.visible=false,glowColour.set(coat.eye),[...root.querySelectorAll("#coats button")].forEach((button,buttonIndex)=>button.setAttribute("aria-pressed",buttonIndex===index));}
  function applyWall(index){
    root.style.background=wallColours[index][1],floorColour.color.set(wallColours[index][2]),[...root.querySelectorAll('#walls button')].forEach((button,buttonIndex)=>button.setAttribute("aria-pressed",buttonIndex===index));}
  coats.forEach((coat,coatAt)=>{
    const button=document.createElement('button');
    button.type='button';
    button.innerHTML="<span class=\"sw\" style=\"background:"+coat.fur+"\"></span>"+coat.name;
    button.onclick=()=>applyCoat(coatAt);
    element("coats").appendChild(button);});
  wallColours.forEach((wall,wallIndex)=>{
    const button=document.createElement('button');
    button.type="button";
    button.innerHTML='<span class="sw" style="background:'+wall[1]+"\"></span>"+wall[0];
    button.onclick=()=>applyWall(wallIndex);
    element("walls").appendChild(button);});
  const sliders=[["headSize",'头的大小',0.75,1.5,0.86],["headW",'头的宽度',0.8,1.35,0.94],["headH","头的高度",0.75,1.25,1.01],["neck","头的高低",-0.3,0.3,0.02],["neckW","脖子宽度",0.8,2.2,1.31],["earSize",'耳朵大小',0.5,1.6,1.05],["earSpread","耳朵间距",0.6,1.4,0.95],["eyeSize","眼睛大小",0.6,1.8,1.2],["eyeSpread","眼睛间距",0.6,1.5,0.9],["eyeY",'眼睛高低',-0.25,0.4,0.31],["eyeTilt","眼睛角度",-0.7,0.7,-0.08],["bodyW","身体宽度",0.7,1.5,0.86],["bodyH","身体高度",0.8,1.3,0.98],['legThick',"腿的粗细",0.5,1.7,0.97],["legGap","两腿间距",0.5,1.8,1],["footSize","脚的大小",0.6,1.7,0.89],["tailThick","尾巴粗细",0.4,1.7,0.73],["shoulderW","脖子下方宽度",0.8,1.6,1.15],["whiskY","胡子高低",-0.15,0.25,0.08]];
  const shape={};
  sliders.forEach(([name,,,,defaultValue])=>shape[name]=defaultValue);
  function applyShape(){
    head.scale.set(shape.headSize*shape.headW,shape.headSize*shape.headH,shape.headSize),eyeGroups.forEach((eyeGroup,isRight)=>{
      const sideSign=isRight?1:-1;
      eyeGroup.position.x=sideSign*0.46*shape.earSpread,eyeGroup.scale.setScalar(shape.earSize);}),neckWidth=shape.neckW,shoulderWidth=shape.shoulderW,rebuildBody(),eyePatches.forEach(eyePatch=>layFur(eyePatch.mesh,eyePatch.x*0.8,clamp(shape.eyeY+0.3,0.34,0.5)-Math.abs(eyePatch.x)*0.25,0.04,0.09,0,0.006)),whiskerTips.forEach(whiskerTip=>{
      const whiskerX=whiskerTip.s*0.4,whiskerY=shape.eyeY*0.35-0.2+shape.whiskY-whiskerTip.i*0.085,whiskerZ=headRadii[2]*Math.sqrt(Math.max(0.03,1-(whiskerX/headRadii[0])**2-(whiskerY/headRadii[1])**2));
      whiskerTip.pivot.position.set(whiskerX,whiskerY,whiskerZ+0.008),whiskerTip.pivot.rotation.set(0,-whiskerTip.s*0.52,whiskerTip.s*(0.2-whiskerTip.i*0.2));}),frontFeet.forEach((foot,footIndex)=>{
      foot.position.x=(footIndex?1:-1)*0.6*shape.bodyW,foot.scale.setScalar(shape.footSize);}),legThickness=0.16*shape.legThick,footSize=shape.footSize;
    for(const sideName of['L','R'])feet[sideName].foot.scale.setScalar(shape.footSize);
    for(const sideName of['L','R']){
      const sideSign=sideName==='L'?-1:1;
      pawRest[sideName].x=sideSign*Math.min(0.25*shape.legGap,0.42*shape.bodyW),pawRest[sideName].y=1.5*shape.bodyH,pawPos[sideName].x=sideSign*0.23*shape.legGap,pawUp[sideName].x=sideSign*0.46*shape.legGap,pawUp[sideName].y=1.1*shape.bodyH;}
    setTailThickness(shape.tailThick),element("shapeOut").value=sliders.filter(([name,,,,defaultValue])=>shape[name]!==defaultValue).map(([name])=>name+'='+shape[name]).join(' ')||'默认';}
  sliders.forEach(([name,label,min,max,defaultValue])=>{
    const labelBox=document.createElement('label');
    labelBox.style.cssText="display:flex;flex-direction:column;font-size:13px;color:var(--muted)";
    labelBox.textContent=label;
    const input=document.createElement('input');
    input.type='range',input.id="sh-"+name,input.min=min,input.max=max,input.step=0.01,input.value=defaultValue;
    input.oninput=()=>{
      shape[name]=+input.value,applyShape();};
    labelBox.appendChild(input);
    element("sliders").appendChild(labelBox);});
  element("btnResetShape").onclick=()=>{
    sliders.forEach(([name,,,,defaultValue])=>{
      shape[name]=defaultValue,element('sh-'+name).value=defaultValue;});
    applyShape();};
  element("btnCopy").onclick=()=>{
    const shapeOut=element('shapeOut'),copied=element('copied');
    shapeOut.select(),(navigator.clipboard?navigator.clipboard.writeText(shapeOut.value):Promise.reject()).then(()=>copied.textContent="已复制，发给我就行",()=>copied.textContent="请手动复制下面这行");};
  const tapDuration=30,tapSlide=46,tapTotal=tapDuration+tapSlide;
  const state={
    'last':performance["now"](),'lastKey':-1000000000,'lastMouse':-1000000000,'lastInput':performance["now"](),'sleepAt':0,'down':new Map(),'thump':0,'thumpSide':0,'jolt':-1000000000,'rate':0,'turn':0,'nod':0,'tilt':0,'lid':0,'blinkAt':performance["now"]()+2500,'blinkUntil':0,'happyUntil':0,'bounceAt':-1000000000,'act':null,'actUntil':0,'nextAct':performance["now"]()+6000,'gazeX':0,'gazeY':0,'pointer':null,'phase':0,'lastSide':'L','alt':'L','spin':0,'spinning':false,'mouseDown':false,'wigX':0,'wigZ':0,'lidDir':1,'mouseLean':0,'sx':0,'fwd':0,'fwdGoal':0,'demoMouse':0,'chips':[],'lastWheel':-1000000000,'wheelAt':-1000000000,'wheelDir':1,'pupil':1};
  const isSleeping=now=>state.sleepAt&&now>state.sleepAt;
  query["get"]("eyes")==="shut"&&(state["blinkUntil"]=10000000000000,state["blinkAt"]=100000000000000);
  if(query["get"]("eyes")==="happy")state["happyUntil"]=10000000000000;
  if(query["get"]("coat"))setTimeout(()=>applyCoat(+query["get"]('coat')),0);
  if(query["get"]("wall"))setTimeout(()=>applyWall(+query['get']('wall')),0);
  const wakeLoop=()=>{
    settleTimer&&!destroyed&&!paused&&(clearTimeout(settleTimer),settleTimer=0,lastRenderAt=-1000000000,frameId=requestAnimationFrame(animate));};
  let sleepAfter=query["get"]('sleep')?+query['get']("sleep")*1000:(options['sleepMinutes']||5)*60000;
  const zzzEl=document["createElement"]("div");
  zzzEl["className"]='zzz',zzzEl["innerHTML"]="<span>Z</span><span>Z</span><span>Z</span>",root["appendChild"](zzzEl),outlineOn&&zzzEl["classList"]["add"]("light-outline");
  const wake=now=>{
    wakeLoop(),state['sleepAt']&&(state["sleepAt"]=0,state['blinkUntil']=now+320,state["blinkAt"]=now+620,state["wokeAt"]=now,state["bounceAt"]=now+150),state["lastInput"]=now;};
  function landFoot(foot,now){
    foot["landed"]=true,foot['landedAt']=now,state['thump']=1,state['thumpSide']=foot['side']==='L'?-1:1,state['jolt']=now;
    const pendingKey=foot['pending'];
    foot["pending"]=null;
    if(!pendingKey)return;
    pendingKey["glow"]=1,pendingKey["down"]=state["down"]['has'](pendingKey["code"]),addChip(pendingKey);}
  function tapPaw(side,x,z,now,key){
    const foot=feet[side];
    if(!foot["landed"])landFoot(foot,now);
    if(foot['mode']==='up')foot["pos"]['copy'](pawUp[side]);
    foot['from']["copy"](foot["pos"]),foot['to']["set"](x,hoverHeight+0.09,z),foot['tapAt']=foot["mode"]==='up'?now-tapDuration:now,foot['landed']=false,foot["pending"]=key||null,foot["mode"]="key",state['lastKey']=now,quietAt=now,state['rate']=Math["min"](12,state['rate']+1),state['lastSide']=side;}
  function pressKey(code,now=performance.now()){
    if(state['down']["has"](code))return;
    wake(now);
  let key=keyByCode['get'](code);
    let side,keyX,keyZ;
    side=code==="Space"&&now-state["lastMouse"]<1600?pawSide==='L'?'R':'L':pawFor(code);
    if(key){
      keyX=key['x'],keyZ=key['z'];
      if(code==="Space")keyX+=(side==='L'?-1:1)*0.3;}
    else{
      if(code==="Escape"&&keyByCode.has("Backquote")){
        const anchor=keyByCode.get("Backquote");
        keyX=anchor['x'],keyZ=anchor['z'];}
      else keyX=(side==='L'?-1:1)*0.8,keyZ=layout['z0']+0.55;
      key={'code':code,'label':offBoardLabel(code),'x':keyX,'z':keyZ,'down':false,'glow':0};}
    state["down"]["set"](code,side),tapPaw(side,keyX,keyZ,now,key),feet[side]["held"]=1;}
  function releaseKey(code){
    const side=state["down"]["get"](code);
    if(!side)return;
    state['down']["delete"](code);
    const key=keyByCode["get"](code);
    if(key)key["down"]=false;
    if(![...state["down"]["values"]()]['includes'](side))feet[side]["held"]=0;
    const now=performance.now();
    state.chips.forEach(chip=>{
      if(chip['code']===code&&!chip["gone"])chip["gone"]=now;});}
  const chars=new Map();
  let lastLayout=-1,layoutBadgeEl=null,layoutBadgeTimer=0;
  const layoutNames={0x1:"AR",0x2:"BG",0x3:"CA",0x4:"ZH",0x5:"CS",0x6:"DA",0x7:"DE",0x8:"EL",0x9:"EN",0xA:"ES",0xB:"FI",0xC:"FR",0xD:"HE",0xE:"HU",0x10:"IT",0x11:"JA",0x12:"KO",0x13:"NL",0x14:"NO",0x15:"PL",0x16:"PT",0x18:"RO",0x19:"РУ",0x1A:"SR",0x1B:"SK",0x1C:"SQ",0x1D:"SV",0x1E:"TH",0x1F:"TR",0x20:"UR",0x21:"ID",0x22:"UA",0x23:"BY",0x24:"SL",0x25:"ET",0x26:"LV",0x27:"LT",0x28:"TJ",0x29:"FA",0x2A:"VI",0x2B:"HY",0x2C:"AZ",0x2F:"MK",0x36:"AF",0x37:"KA",0x39:"HI",0x3E:"MS",0x3F:"KZ",0x40:"KG",0x41:"SW",0x42:"TK",0x43:"UZ",0x44:"TT",0x45:"BN",0x46:"PA",0x47:"GU",0x48:"OR",0x49:"TA",0x4A:"TE",0x4B:"KN",0x4C:"ML",0x4E:"MR",0x50:"MN",0x53:"KM",0x54:"LO",0x55:"MY",0x59:"SD",0x5B:"SI",0x5E:"AM",0x61:"NE",0x63:"PS",0x64:"FIL",0x68:"HA",0x6A:"YO",0x6D:"BA",0x70:"IG",0x72:"OM",0x77:"SO",0x80:"UG",0x87:"RW",0x8C:"FA",0x92:"KU"};
  const layoutLabel=lang=>layoutNames[lang&0x3ff]||'0x'+lang.toString(16).toUpperCase();
  const showLayoutBadge=lang=>{
    if(!layoutBadgeEl){
      layoutBadgeEl=document.createElement("div");
      layoutBadgeEl.style.cssText="position:absolute;top:8px;right:8px;padding:0 6px;border-radius:6px;background:#17171b;border:1.5px solid #fffdf4;color:#fffdf4;font:700 13px ui-rounded, 'SF Pro Rounded', system-ui, sans-serif;pointer-events:none;transition:opacity .2s;opacity:0";
      root.appendChild(layoutBadgeEl);}
    layoutBadgeEl.textContent=layoutLabel(lang),layoutBadgeEl.style.opacity="1";
    clearTimeout(layoutBadgeTimer),layoutBadgeTimer=setTimeout(()=>{
      layoutBadgeEl.style.opacity="0";},1800);};
  let keyLabelsOn=options["keyLabels"]!==false;
  function addChip(key){
    if(spinning)return;
    const chipEl=document["createElement"]("div");
    chipEl["className"]="chip";
    if(!keyLabelsOn)chipEl["style"]["display"]='none';
    chipEl["style"]["opacity"]="0";// hidden until the frame loop positions it, else it flashes at the stage corner
    chipEl["textContent"]=chars.get(key.code)||key['label'],root["appendChild"](chipEl),state['chips']["push"]({
      'el':chipEl,'k':key,'code':key["code"],'born':performance["now"](),'gone':0});}
  let demoRunning=false;
  const stopDemo=()=>{
    if(!demoRunning)return;
    demoRunning=false,element("btnDemo").textContent="播放演示",statusEl.textContent='正在跟随你的键盘',[...state.down.keys()].forEach(releaseKey);};
  let lastPointer=null;
  on('pointermove',event=>{
    const rect=root["getBoundingClientRect"]();
    state["pointer"]={
      'x':(event["clientX"]-rect["left"])/rect['width']*2-1,'y':(event["clientY"]-rect["top"])/rect["height"]*2-1};
    if(event["pointerType"]==="touch")return;
    if(lastPointer){
      const dx=event["clientX"]-lastPointer['x'],dy=event["clientY"]-lastPointer['y'];
      if(Math["abs"](dx)+Math["abs"](dy)>2){
        const now=performance["now"]();
        wake(now),state["lastMouse"]=now,state["wigX"]=clamp(state["wigX"]+dx*0.004,-0.16,0.16),state["wigZ"]=clamp(state["wigZ"]+dy*0.004,-0.12,0.12);}}
    lastPointer={
      'x':event["clientX"],'y':event['clientY']};});
  const raycaster=new THREE.Raycaster();
  const pointerNdc=new THREE.Vector2();
  const sideAt=event=>{
    if(!root["contains"](event["target"])||event['target']['closest']&&event["target"]["closest"]("button, input, a"))return 0;
    const rect=renderer["domElement"]["getBoundingClientRect"]();
    pointerNdc["set"]((event["clientX"]-rect["left"])/rect['width']*2-1,-((event['clientY']-rect["top"])/rect["height"]*2-1)),raycaster["setFromCamera"](pointerNdc,camera);
    if(!raycaster["intersectObject"](head,true)['length'])return 0;
    return scratchPos["setFromMatrixPosition"](head["matrixWorld"])["project"](camera),pointerNdc['x']>scratchPos['x']?-1:1;};
  on('pointerdown',event=>{
    const now=performance.now(),side=sideAt(event);
    if(side){
      wake(now),state.pet=true,state.petSide=side,state.happyUntil=1000000000000000;
      return;}});
  on("pointerout",event=>{
    if(!event.relatedTarget&&!everywhere)state.pointer=null;});
  const stopPetting=()=>{
    state.pet&&(state.pet=false,state.happyUntil=performance.now()+900);};
  const noteWheelTurn=(direction,now=performance.now())=>{
    wake(now),state.lastMouse=now,state.lastWheel=now,(now-state.wheelAt>170||direction!==state.wheelDir)&&(state.wheelAt=now,state.wheelDir=direction);};
  on("wheel",event=>{
    if(event.deltaY)noteWheelTurn(Math.sign(event.deltaY));},{
    'passive':true});
  on("pointerup",stopPetting);
  on("pointercancel",stopPetting);
  on("blur",stopPetting);
  on("visibilitychange",()=>pause(document.hidden));
  on("pointermove",event=>{
    if(state.pet&&event.buttons===0)stopPetting();});
  element('btnDemo').onclick=()=>{
    if(demoRunning)stopDemo();
    else demoRunning=true,demoLetters=0,demoNextAt=performance.now()+300,element('btnDemo').textContent="停止演示",statusEl.textContent="演示中，敲任意键接管";};
  element('btnSleep').onclick=()=>{
    stopDemo(),state.sleepAt=performance.now()+300,state.lastKey=state.lastMouse=-1000000000;};
  element("btnSpin").onclick=()=>{
    state.spinning=true,state.spin=0;};
  const demoPhrase="hello xiaozhi ";
  let demoLetters=0,demoNextAt=performance["now"]()+900,demoTimer=null,demoGreeted=false;
  function stepDemo(now){
    if(!demoRunning||now<demoNextAt)return;
    if(demoTimer){
      releaseKey(demoTimer),demoTimer=null,demoNextAt=now+randomBetween(70,170);
      demoGreeted&&(demoGreeted=false,demoNextAt=now+6200,state['demoMouse']=now+4600,state["lastMouse"]=now);
      return;}
    const letter=demoPhrase[demoLetters++],code=letter==='\x20'?"Space":"Key"+letter["toUpperCase"]();
    pressKey(code,now),demoTimer=code,demoNextAt=now+randomBetween(80,130),demoLetters>=demoPhrase['length']&&(demoLetters=0,demoGreeted=true);}
  const mouseAt=vec3(0,0,0),scratchPos=vec3(0,0,0),pawTarget=vec3(0,0,0),excite=0;
  let sway=0,bounce=0,loafing=0,heightScale=1,bodyShiftX=0,bodyShiftZ=0,yawn=0,inLeap=false;
  let stretching=false,licking=false,yawning=false,pouncing=false,inLanding=false,beingPetted=false;
  let staring=false,followingPointer=false,recentKey=false;
  const gaze=[0,0];

  function updateMouseWiggle(now,delta,approach,keyboardUp,pointerRecently){
    state.wigX*=Math.exp(-delta*5),state.wigZ*=Math.exp(-delta*5),state.mouseLean+=((pointerRecently?1:0)-state.mouseLean)*approach(6);
    const wheelSpinning=now-state.lastWheel<260;
    wheel.scale.set(1,wheelSpinning?1.4:1,1),wheel.rotation.x=wheelSpinning?Math.sin(clamp((now-state.wheelAt)/170,0,1)*Math.PI)*0.4*state.wheelDir:0;
    keyRoot.position.set(keyAnchor.x+(leanSide>0?Math.min(state.wigX,0.05):Math.max(state.wigX,-0.05)),0,keyAnchor.z+state.wigZ);
    mouseHead.material.color.copy(mouseColour).lerp(wheel.material.color,state.mouseDown&&keyboardUp&&(state.btnM||!state.btnL&&!state.btnR)?1:0);
    eyeRight.visible=!!state.btnL&&state.mouseDown&&keyboardUp,eyeLeft.visible=!!state.btnR&&state.mouseDown&&keyboardUp,state.rate*=Math.exp(-delta*1.2);
    state.thump*=Math.exp(-delta*13);}

  function waitForBreathSlot(){
    const frameTime=performance.now(),quiet=frameTime-Math.max(state.lastKey,state.lastMouse,state.wokeAt||0,lookedAtAt)>8000&&!state.pet&&frameTime>=state.happyUntil,breathPeriod=quiet?isSleeping(frameTime)?125:66:33,sinceRender=breathPeriod-(frameTime-lastRenderAt);
    if(sinceRender>4){
      frameId=0,settleTimer=setTimeout(()=>{
        settleTimer=0;
        if(!destroyed)frameId=requestAnimationFrame(animate);},sinceRender-2);
      return true;}
    lastRenderAt=frameTime;
    return false;}

  function syncRenderer(widthPx,heightPx){
    if(renderer.domElement.width!==Math.round(widthPx*renderer.getPixelRatio())||renderer.domElement.height!==Math.round(heightPx*renderer.getPixelRatio())){
      renderer.setSize(widthPx,heightPx,false),camera.aspect=widthPx/heightPx,camera.fov=widthPx/heightPx<1?38:31,camera.updateProjectionMatrix();}}

  function updateCamera(now,delta){
    if(query.has('a'))state.spin=+query.get('a');
    state.spinning&&(state.spin+=delta*2.4,state.spin>=Math.PI*2&&(state.spin=0,state.spinning=false));
    camera.position.set(Math.sin(state.spin)*eyeLookAt.z,eyeLookAt.y,Math.cos(state.spin)*eyeLookAt.z+(1-Math.cos(state.spin))*headAt.z);
    camera.lookAt(headAt);}

  function updateKeys(now,delta,asleep){
    const joltTremor=0.03*Math.exp(-(now-state.jolt)/55);
    keyGroup.position.y=-joltTremor;
    keyByCode.forEach(key=>{
      if(!key.down&&key.glow>0)key.glow=Math.max(0,key.glow-delta*5);
      key.mesh.position.y=0.145-(key.down?0.045:0),key.mesh.material.color.copy(key.base).lerp(glowColour,key.glow);});
    state.phase+=delta*(asleep?0.9:1.7+Math.min(1.4,state.rate*0.14));}

  function updatePose(now,delta,approach,asleep,justTyped,engaged,pointerRecently){
    sway=reducedMotion?0:Math.sin(state.phase);
    const bounceT=(now-state.bounceAt)/420;
    bounce=bounceT<1?Math.sin(Math.PI*bounceT):0;
    const leanFromPaws=(feet.L.pos.z>0.86?feet.L.pos.x-pawPos.L.x:0)+(feet.R.pos.z>0.86?feet.R.pos.x-pawPos.R.x:0),act=state.act,actLeft=state.actUntil-now;
    stretching=act==="stretch";
    licking=act==="lick";
    yawning=act==='yawn';
    const wagging=act==='tail';
    pouncing=act==="pounce";
    yawn=yawning?Math.sin(clamp(1-actLeft/1900,0,1)*Math.PI)**0.7:0;
    inLeap=pouncing&&actLeft>520;
    inLanding=pouncing&&actLeft<=520&&actLeft>120;
    pouncing&&actLeft<=520&&!state.pounced&&(state.pounced=true,state.bounceAt=now);
    if(!pouncing)state.pounced=false;
    state.loaf=0,state.low=(state.low||0)+((stretching?1:inLeap?0.55:0)-(state.low||0))*approach(inLeap?9:5);
    loafing=state.loaf,heightScale=1-0.4*loafing-0.16*state.low;
    bodyInner.scale.set(shape.bodyW*(1+0.14*loafing+sway*(0.012+0.012*loafing)-bounce*0.03),shape.bodyH*heightScale*(1+sway*0.012+bounce*0.05-state.thump*(0.012+0.02*excite)),1+0.1*loafing+sway*0.02);
    let furthestPawZ=0;
    for(const sideName of pawSides){
      const foot=feet[sideName];
      if(foot.held||now-foot.tapAt<260)furthestPawZ=Math.max(furthestPawZ,foot.to.z);}
    if(furthestPawZ)state.fwdGoal=clamp(0.14+(furthestPawZ-layout.z0)*0.32,0.14,0.42);
    state.fwd+=((asleep?0:pointerRecently?0.2:engaged?state.fwdGoal:0)-state.fwd)*approach(7),state.sx+=(clamp(leanFromPaws*0.13,-0.2,0.2)-leanSide*state.mouseLean*0.24-state.sx)*approach(9);
    bodyShiftX=state.sx+state.thump*state.thumpSide*0.012+(inLeap?Math.sin(now/55)*0.02:0),bodyShiftZ=state.fwd;
    bodyGroup.matrix.set(1,bodyShiftX,0,0,0,1-bodyShiftZ*bodyShiftZ*0.35,0,0,0,bodyShiftZ,1,0,0,0,0,1);
    state.tailDown=(state.tailDown||0)+((asleep?1:0)-(state.tailDown||0))*approach(2.6);
    shapeTail(state.tailDown<0.003?0:state.tailDown>0.997?1:state.tailDown,wagging?Math.sin(now/85)*Math.sin(clamp(1-actLeft/1400,0,1)*Math.PI):inLeap?Math.sin(now/60)*0.5:0);
    tailMesh.rotation.z=Math.sin(now/900)*0.05*(1-state.tailDown)+(justTyped?Math.sin(now/(160-70*excite))*(0.02+0.07*excite):0);
    beingPetted=now<state.happyUntil;
    const idle=!justTyped&&!asleep&&!beingPetted&&!pointerRecently;
    state.wantStretch&&(state.wantStretch=false,idle&&!reducedMotion&&(state.act="stretch",state.actUntil=now+1700,state.nextAct=now+randomBetween(6000,12000)));
    if(idle&&!reducedMotion&&now>state.nextAct){
      const acts=["lookL","lookR","tilt",'ear',"ear",'lick',"lick","stare","stare"];
      state.act=acts[Math.floor(Math.random()*acts.length)],state.actUntil=now+({'ear':420,'lick':3200,'stare':4200}[state.act]||1700),state.nextAct=now+randomBetween(6000,14000);}
    if(state.act&&(now>state.actUntil||!idle))state.act=null;}

  function updateGaze(now,approach,asleep,justTyped,pointerRecently){
    recentKey=justTyped&&now-state.lastKey<1000;
    followingPointer=pointerRecently&&state.pointer&&!(demoRunning&&now<state.demoMouse);
    let lookX=0,lookY=0;
    followingPointer&&(scratchPos.setFromMatrixPosition(head.matrixWorld).project(camera),lookX=state.pointer.x-scratchPos.x,lookY=state.pointer.y+scratchPos.y);
    if(followingPointer)softLimit(lookX*2.2,lookY*2.2,0.8,gaze);
    else if(state.pointer)softLimit(state.pointer.x*1.2,state.pointer.y*1.3,0.8,gaze);
    else gaze[0]=0,gaze[1]=0;
    let hover=0;
    if(state.pointer&&!asleep){
      if(!followingPointer)scratchPos.setFromMatrixPosition(head.matrixWorld).project(camera);
      hover=1-smoothstep(0.25,1.6,Math.hypot(state.pointer.x-scratchPos.x,state.pointer.y+scratchPos.y));}
    staring=!asleep&&!beingPetted&&!state.pet&&(now<state.stareManual||!justTyped&&!pointerRecently&&(state.act==="stare"||now-Math.max(state.lastMouse,state.lastKey,lookedAtAt||0)>9000));
    state.pupil+=((asleep?1:staring?1.5:0.85+0.6*hover)-state.pupil)*approach(4);
    const eyeX=asleep||staring?0:followingPointer?gaze[0]*0.4:pointerRecently?-0.36*leanSide:recentKey?state.lastSide==='L'?-0.3:0.3:state.act==='lookL'?-0.45:state.act==='lookR'?0.45:state.pointer&&!justTyped?gaze[0]*0.22:0,eyeY=asleep?0.5:staring?-0.03:yawning?-0.3*yawn:inLeap?0.16:beingPetted?-0.12:licking?0.34+Math.sin(now/140)*0.09:stretching?-0.18:recentKey?0.3:followingPointer?clamp(gaze[1]*0.4,-0.28,0.4):pointerRecently?0.22:state.pointer&&!justTyped?clamp(gaze[1]*0.2,-0.16,0.2):0,eyeTilt=asleep?0.16:licking?-0.12:state.act==="tilt"?0.2:beingPetted?(state.petSide||-1)*0.1+Math.sin(now/330)*0.06:0;
    state.turn+=(eyeX-state.turn)*approach(7),state.nod+=(eyeY-state.nod)*approach(6),state.tilt+=(eyeTilt-state.tilt)*approach(5);
    const wakeFade=(now-(state.wokeAt||-1000000000))/750;
    state.shake=wakeFade>0.15&&wakeFade<1?Math.sin(wakeFade*26)*0.16*(1-wakeFade):0;}

  function updateHead(now,elapsed,asleep,approach,pointerRecently){
    head.rotation.set(state.nod+state.thump*(0.05+0.05*excite),state.turn+state.shake,state.tilt);
    head.position.z=0.1-bodyShiftZ*0.5+0.3*loafing;
    head.position.y=(2.3*shape.bodyH+shape.neck)*(1-0.43*loafing-0.16*state.low)+sway*0.018+bounce*0.09-(asleep?0.14:0)-state.thump*0.02;
    const headRestY=head.position.y;
    headPivot.matrix.set(1,-bodyShiftX,0,bodyShiftX*headRestY,0,1,0,0,0,-bodyShiftZ,1,bodyShiftZ*headRestY,0,0,0,1);
    const earTilt=state.act==="ear"?Math.sin((state.actUntil-now)/420*Math.PI*2)*0.28:0,lidRest=state.lidDir<0?0.2*smoothstep(0.5,1,state.lid):0;
    eyeGroups[0].rotation.z=0.24+lidRest+earTilt,eyeGroups[1].rotation.z=-0.24-lidRest-earTilt*0.5,eyeGroups[0].rotation.x=eyeGroups[1].rotation.x=-0.32*excite;
    if(elapsed>0.4){
      state.blinkUntil=0,state.blinkAt=now+randomBetween(1500,3000);
      if(!asleep&&!beingPetted&&!licking&&!stretching)state.lid=0;}
    now>state.blinkAt&&(state.blinkUntil=now+130,state.blinkAt=now+randomBetween(2600,5600));
    state.lidDir=1;
    const eyesShut=asleep||spinning||now<state.blinkUntil||beingPetted||licking||stretching||yawn>0.25?1:0;
    state.lid+=(eyesShut-state.lid)*(1-Math.exp(-elapsed*(eyesShut>state.lid?34:16)));
    const eyeLookX=staring?0:followingPointer?gaze[0]:pointerRecently?-0.8*leanSide:recentKey?state.lastSide==='L'?-0.5:0.5:state.pointer?gaze[0]:0,eyeLookY=staring?0:followingPointer?gaze[1]:recentKey||pointerRecently?1:state.pointer?gaze[1]:0;
    state.gazeX+=(eyeLookX-state.gazeX)*approach(9),state.gazeY+=(eyeLookY-state.gazeY)*approach(9);}

  function drawEyes(now){
    const eyeScale=(recentKey?1.25:pouncing?1.9:1)*(1-0.3*excite),eyeSpread=0.37*shape.eyeSpread,eyeHeight=shape.eyeY,eyeSize=0.205*shape.eyeSize,eyeOpenHeight=eyeSize*0.74,lidAmount=state.lid,lidDirection=state.lidDir||1;
    for(const eye of mouthPatches){
      const closing=lidDirection<0,nearlyShut=lidAmount>0.7,lidHeight=eyeOpenHeight*mix(1,closing?0.7:0.3,smoothstep(0,0.8,lidAmount)),eyeCentreY=eyeHeight+(lidDirection*lidHeight*(closing?0.84:0.7)-eyeOpenHeight)*smoothstep(0.35,0.7,lidAmount);
      eye.iris.material=nearlyShut?eye.s<0?partColours.shut:partColours.shut2:eye.s<0?partColours.eye:partColours.eye2,layFur(eye.iris,eye.s*eyeSpread,eyeCentreY,eyeSize*(nearlyShut?closing?0.8:0.92:1),lidHeight,eye.s*shape.eyeTilt,0.008);
      const pupilInset=eyeSize*0.3*eyeScale*state.pupil,pupilX=clamp(state.gazeX*eyeSize*0.42,-(eyeSize*0.9-pupilInset),eyeSize*0.9-pupilInset),pupilMax=lidHeight*Math.sqrt(Math.max(0,1-((Math.abs(pupilX)+pupilInset*0.7)/eyeSize)**2)),pupilWidth=Math.min(eyeSize*0.62,pupilMax*0.68),pupilY=clamp(-state.gazeY*eyeOpenHeight*0.34,-(pupilMax-pupilWidth),pupilMax-pupilWidth);
      layFur(eye.pupil,eye.s*eyeSpread+pupilX,eyeCentreY+pupilY,pupilInset,pupilWidth,eye.s*shape.eyeTilt*0.5,0.013),eye.pupil.visible=lidAmount<0.45,eye.lid.visible=nearlyShut;
      if(nearlyShut)layFur(eye.lid,eye.s*eyeSpread,eyeCentreY+lidDirection*lidHeight*(closing?0.32:0.6),eyeSize*(closing?0.8:1.08),lidHeight,eye.s*shape.eyeTilt,0.018);
      const lidCurve=closing?smoothstep(0.5,1,lidAmount):0;
      eye.blush.visible=lidCurve>0.02;
      if(eye.blush.visible)layFur(eye.blush,eye.s*eyeSpread*1.42,eyeHeight-eyeSize*1.3,eyeSize*0.46*lidCurve,eyeSize*0.25*lidCurve,0,0.007);}}

  function updateFeet(now,approach,keyboardUp,engaged){
    for(const sideName of pawSides){
      const foot=feet[sideName],sinceTap=now-foot.tapAt;
      if(sinceTap<tapTotal){
        const lifted=1-Math.pow(1-Math.min(1,sinceTap/60),3);
        foot.pos.lerpVectors(foot.from,foot.to,lifted),foot.pos.y=sinceTap<tapDuration?mix(foot.from.y,Math.max(foot.from.y,foot.to.y+0.7),sinceTap/tapDuration):mix(Math.max(foot.from.y,foot.to.y+0.7),foot.to.y-0.03,Math.pow((sinceTap-tapDuration)/tapSlide,2));}
      else{
        if(!foot.landed)landFoot(foot,now);
        if(foot.held)foot.pos.x+=(foot.to.x-foot.pos.x)*approach(30),foot.pos.z+=(foot.to.z-foot.pos.z)*approach(30),foot.pos.y+=(foot.to.y-0.04-foot.pos.y)*approach(30);
        else if(sideName===pawSide&&keyboardUp&&sinceTap>tapTotal+110){
          foot.mode='mouse',pawTarget.copy(keyRoot.position),pawTarget.y=0.3-(state.mouseDown?0.05:0),pawTarget.z+=0.02;
          if(now-state.lastWheel<420){
            const wheelPhase=clamp((now-state.wheelAt)/170,0,1);
            pawTarget.y=0.34-0.045*Math.sin(Math.PI*wheelPhase),pawTarget.z+=0.04+state.wheelDir*mix(0.015,-0.015,wheelPhase),foot.pos.lerp(pawTarget,approach(30));}
          else foot.pos.lerp(pawTarget,approach(16));}
        else if(licking&&sideName==='R'&&sinceTap>tapTotal+110)foot.mode="lick",head.getWorldPosition(pawTarget),pawTarget.x+=0.06,pawTarget.y+=-0.5*shape.headSize-Math.sin(now/140)*0.06,pawTarget.z+=0.66*shape.headSize,foot.pos.lerp(pawTarget,approach(12));
        else if(inLanding&&sideName===(state.pointer&&state.pointer.x>0?'R':'L')&&sinceTap>tapTotal+110)foot.mode="swat",pawTarget.set((sideName==='L'?-1:1)*0.62,1.25,1.05),foot.pos.lerp(pawTarget,approach(26));
        else if((stretching||loafing>0.05)&&sinceTap>tapTotal+110)foot.mode="rest",pawTarget.copy(pawPos[sideName]),pawTarget.z+=stretching?0.85:0.2*loafing,foot.pos.lerp(pawTarget,approach(8));
        else if(sinceTap>tapTotal+110){
          foot.mode=engaged?'up':"rest";
          const footTarget=engaged?pawTarget.copy(pawUp[sideName]):pawPos[sideName];
          if(engaged)footTarget.z+=bodyShiftZ*0.6;
          foot.pos.lerp(footTarget,approach(engaged?20:9));
          if(engaged)foot.pos.y+=Math.sin(now/240+(sideName==='L'?0:1.8))*0.004;}}
      mouseAt.copy(pawRest[sideName]),mouseAt.x+=bodyShiftX*mouseAt.y,mouseAt.z+=bodyShiftZ*mouseAt.y,mouseAt.y=mouseAt.y*(1-bodyShiftZ*bodyShiftZ*0.35)*heightScale+sway*0.02+bounce*0.06,placeFoot(foot,mouseAt);}}

  function updateOverlays(now,widthPx,heightPx,asleep){
    resize(),tongue.visible=licking&&feet.R.mode==="lick";
    if(tongue.visible){
      const tailWag=Math.sin(now/140);
      tongue.position.y=-0.38-0.05*tailWag,tongue.scale.set(0.06,0.085+0.03*tailWag,0.04);}
    mouthPatch.visible=yawn>0.04;
    if(mouthPatch.visible)layFur(mouthPatch,0,-0.29-0.05*yawn,0.03+0.085*yawn,0.01+0.14*yawn,0,0.012);
    zzzEl.style.display=asleep?"block":"none";
    asleep&&(head.getWorldPosition(scratchPos),scratchPos.x+=0.5,scratchPos.y+=0.5,scratchPos.project(camera),zzzEl.style.left=(scratchPos.x+1)/2*widthPx+'px',zzzEl.style.top=(1-scratchPos.y)/2*heightPx+'px');
    let kept=0;
    for(const chip of state.chips){
      if(!chip.gone&&now-chip.born>500)chip.gone=now;
      const fade=chip.gone?(now-chip.gone)/240:0;
      if(fade>=1){
        chip.el.remove();
        continue;}
      scratchPos.set(chip.k.x,0.75,chip.k.z).project(camera),chip.el.style.left=clamp((scratchPos.x+1)/2*widthPx,24,widthPx-24)+'px',chip.el.style.top=clamp((1-scratchPos.y)/2*heightPx-fade*8,22,heightPx-6)+'px',chip.el.style.opacity=String(Math.min(1,(now-chip.born)/80)*(1-fade)),state.chips[kept++]=chip;}
    state.chips.length=kept;}

  function animate(){
    const now=performance.now(),elapsed=Math.min(1,(now-state.last)/1000),delta=Math.min(0.05,elapsed);
    state.last=now,approachDelta=delta;
    stepDemo(now);
    if(!state.sleepAt&&!demoRunning&&now-state.lastInput>sleepAfter)state.sleepAt=now;
    query.get("pose")&&(state.act=query.get("pose"),state.actUntil=now+(+query.get("left")||900));
    const asleep=isSleeping(now),justTyped=now-state.lastKey<3000,engaged=query.has('hover')||now-state.lastKey<900;
    demoRunning&&now<state.demoMouse&&(state.lastMouse=now,state.wigX=Math.sin(now/170)*0.12,state.wigZ=Math.cos(now/230)*0.08,state.mouseDown=state.demoMouse-now<900&&state.demoMouse-now>650);
    const keyboardUp=keyRoot.visible&&now-state.lastMouse<1600&&!asleep,pointerRecently=keyRoot.visible&&now-state.lastMouse<2200&&state.lastMouse>state.lastKey&&!asleep;
    updateMouseWiggle(now,delta,approach,keyboardUp,pointerRecently);
    if(destroyed||paused){
      frameId=0;
      return;}
    if(waitForBreathSlot())return;
    const widthPx=root.clientWidth,heightPx=root.clientHeight;
    if(!widthPx||!heightPx){
      frameId=requestAnimationFrame(animate);
      return;}
    zzzEl.style.fontSize=widthPx*0.063+'px';
    syncRenderer(widthPx,heightPx);
    updateCamera(now,delta);
    updateKeys(now,delta,asleep);
    updatePose(now,delta,approach,asleep,justTyped,engaged,pointerRecently);
    updateGaze(now,approach,asleep,justTyped,pointerRecently);
    updateHead(now,elapsed,asleep,approach,pointerRecently);
    drawEyes(now);
    updateFeet(now,approach,keyboardUp,engaged);
    updateOverlays(now,widthPx,heightPx,asleep);
    frameId=requestAnimationFrame(animate);}
  const indexOfCoat=id=>Math.max(0,coats.findIndex(coat=>coat.id===id));
  const resetCoat=()=>{
    eyeColourOverride&&(partColours.eye.color.set(eyeColourOverride),partColours.eye2.color.set(eyeColourOverride),partColours.shut.color.set(eyeColourOverride),partColours.shut2.color.set(eyeColourOverride),glowColour.set(eyeColourOverride));
    if(keyColourOverride)glowColour.set(keyColourOverride);};
  const hexOf=(colour,fallback)=>'#'+new THREE.Color(colour).multiplyScalar(fallback).getHexString();
  const luminance=colour=>{
    const parsed=new THREE.Color(colour);
    return 0.2126*parsed.r+0.7152*parsed.g+0.0722*parsed.b;};
  const coatFrom=spec=>{
    const hexOr=(value,fallback)=>/^#[0-9a-fA-F]{6}$/.test(value||'')?value:fallback,fur=hexOr(spec.fur,"#a08a6c"),pattern=spec.pattern||"solid",furDarkness=luminance(fur),isDark=furDarkness<0.08,isPale=furDarkness>0.7,patch=pattern==='bicolor'||pattern==="tabbyWhite"?hexOr(spec.white,"#f8f6ef"):fur;
    return{
      'id':"custom",'name':'自定义','pattern':pattern.startsWith("tabby")?"tabby":pattern==='calico'?"calico":'','dark':isDark,'pale':isPale,'fur':fur,'patch':patch,'stripe':pattern.startsWith("tabby")?hexOr(spec.stripe,hexOf(fur,0.55)):fur,'patchA':hexOr(spec.spotA,"#e9973f"),'patchB':hexOr(spec.spotB,"#1d1c1a"),'ear':hexOr(spec.ear,fur),'tail':hexOr(spec.tail,fur),'inner':hexOr(spec.inner,"#e6a6a0"),'eye':hexOr(spec.eyeLeft,"#e2b93b"),'eye2':hexOr(spec.eyeRight,hexOr(spec.eyeLeft,'#e2b93b')),'line':isPale?'#8a8676':isDark?"#8b8f86":hexOf(fur,0.4),'whisker':isPale?"#b5b1a2":"#f4f4ee",'whiskerOut':isPale?'#b5b1a2':isDark?fur:undefined};};
  const tapAlternate=mode=>{
    const now=performance.now(),side=mode==="Left"?'R':'L';
    wake(now),tapPaw(side,(side==='L'?-1:1)*randomBetween(0.45,1),layout.z0+randomBetween(0.35,0.7),now,null);};

  coatIndex=indexOfCoat(options.coat),applyCoat(coatIndex),applyShape(),frameId=requestAnimationFrame(animate);
  let heldCodes=new Set(),heldCount=0,lastCount=0;
  const holdDelay=1400,repeatDelay=60000,heldKeys=new Map();
  let holdKeysOn=options.holdKeys!==false;
  const isModifier=code=>/^(Meta|Control|Alt)(Left|Right)$/.test(code),anyModifier=codes=>[...codes].some(isModifier),holdTimer=setInterval(()=>{
    const now=performance.now();
    for(const [code,entry]of heldKeys)now-entry.at>(code==="CapsLock"?300:entry.command||!holdKeysOn?holdDelay:repeatDelay)&&(releaseKey(code),heldKeys.delete(code));
    if(state.mouseDown&&lastCount&&now-lastCount>repeatDelay)state.mouseDown=false;},200);
  const setInput=(codes,set)=>{
    for(const code of heldCodes)!codes.has(code)&&(releaseKey(code),heldKeys.delete(code));
    const hasModifier=anyModifier(codes);
    for(const code of codes)if(!heldCodes.has(code))pressKey(code),heldKeys.set(code,{
      'at':performance.now(),'command':hasModifier&&!isModifier(code)});
    else{
      if(hasModifier&&heldKeys.has(code)&&!isModifier(code))heldKeys.get(code).command=true;}
    heldCodes=new Set(codes);
    const now=performance.now(),count=set.size;
    count!==heldCount&&(wake(now),state.lastMouse=now,state.mouseDown=count>0,heldCount=count,lastCount=count>0?now:0),state.btnL=set.has('left'),state.btnR=set.has('right'),state.btnM=set.has("middle");};

  const setChar=(code,ch,layoutId)=>{
    const key=keyByCode.get(code);
    if(key&&!spinning){
      const text=String(ch),charCode=text.charCodeAt(0);
      if(!text.trim()||charCode<32||charCode===127)return;
      if(ch.toUpperCase()!==ch)ch=ch.toUpperCase();
      chars.set(code,ch);
      state.chips.forEach(chip=>{
        if(chip.code===code&&!chip.gone)chip.el.textContent=ch;});
      paintCap(key.cap,ch),key.cap.texture.needsUpdate=true;}
    const lang=layoutId&0xffff;
    if(lang!==lastLayout)lastLayout=lang,showLayoutBadge(lang);};
  const clearChar=code=>{
    const key=keyByCode.get(code);
    if(key&&chars.delete(code)){
      state.chips.forEach(chip=>{
        if(chip.code===code&&!chip.gone)chip.el.textContent=key.label;});
      paintCap(key.cap,key.label),key.cap.texture.needsUpdate=true;}};

  const tap=now2=>{
    if(!needsRender){
      tapAlternate(now2);
      return;}
    const now3=performance.now();
    setTimeout(()=>{
      if(!destroyed&&quietAt<now3&&!state.down.size&&!heldCodes.size)tapAlternate(now2);},45);};

  const setOptions=next=>{
    if("showKeyboard"in next)keyGroup.visible=!!next.showKeyboard;
    if("showMouse"in next)keyRoot.visible=!!next.showMouse;
    'followKeys'in next&&(needsRender=!!next.followKeys,!needsRender&&([...state.down.keys()].forEach(releaseKey),heldCodes=new Set(),heldKeys.clear()));
    if("leftMouse"in next)isNarrowKey(!!next.leftMouse);
    "customCoat"in next&&next.customCoat&&(coats[indexOfCoat("custom")]=coatFrom(next.customCoat),!("coat"in next)&&coats[coatIndex].id==="custom"&&(applyCoat(coatIndex),resetCoat()));
    "coat"in next&&(coatIndex=indexOfCoat(next.coat),applyCoat(coatIndex),resetCoat());
    "eyeColor"in next&&(eyeColourOverride=next.eyeColor||'',applyCoat(coatIndex),resetCoat());
    "keyColor"in next&&(keyColourOverride=next.keyColor||'',applyCoat(coatIndex),resetCoat());
    if("mouseColor"in next)wheel.material.color.set(next.mouseColor||'#f2b25c');
    if("capLetters"in next)keys.forEach(chip=>{
      chip.visible=next.capLetters===true;});
    if('boardColor'in next)board.material.color.set(next.boardColor||"#22231f");
    if("mouseBodyColor"in next)mouseColour.set(next.mouseBodyColor||"#fbfbf3");
    if("sleepMinutes"in next&&!query.get("sleep"))sleepAfter=clamp(+next.sleepMinutes||5,1,120)*60000;
    if("outline"in next)outlineOn=next.outline===true,zzzEl["classList"]["toggle"]("light-outline",outlineOn);
    if('holdKeys'in next)holdKeysOn=next.holdKeys!==false;
    "keyLabels"in next&&(keyLabelsOn=next.keyLabels!==false,state.chips.forEach(chip=>chip.el.style.display=keyLabelsOn?'':"none"));
    if('everywhere'in next){
      everywhere=!!next.everywhere;
      if(!everywhere)state.pointer=null;}};

  const lookAt=(x,y)=>{
    if(!everywhere||!Number.isFinite(x)||!Number.isFinite(y))return;
    state.pointer={
      'x':clamp(x,-40,40),'y':clamp(y,-40,40)},lookedAtAt=performance.now();};

  const pause=value=>{
    paused=!!value;
    if(!paused&&!frameId&&!settleTimer&&!destroyed)frameId=requestAnimationFrame(animate);};

  const setSecure=pauseFlag=>{
    const wasSpinning=spinning;
    spinning=!!pauseFlag,spinning&&!wasSpinning&&([...state.down.keys()].forEach(releaseKey),heldCodes=new Set(),heldKeys.clear(),[...chars.keys()].forEach(clearChar),state.chips.forEach(chip=>chip.el.remove()),state.chips.length=0,wake(performance.now()));};

  const releasePet=()=>{
    stopPetting();};

  const wheelTurn=direction=>{
    noteWheelTurn(direction<0?-1:1);};

  const mouseMoved=()=>{
    const now=performance.now();
    wake(now),state.lastMouse=now,state.wigX=clamp(state.wigX+randomBetween(-0.07,0.07),-0.16,0.16),state.wigZ=clamp(state.wigZ+randomBetween(-0.06,0.06),-0.12,0.12);};

  const clear=()=>{
    [...state.down.keys()].forEach(releaseKey),heldCodes=new Set(),heldKeys.clear(),heldCount=0,lastCount=0,state.mouseDown=false,state.btnL=state.btnR=state.btnM=false;};

  const readState=()=>{
    const now=performance.now();
    return isSleeping(now)?'sleeping':state.pet||now<state.happyUntil?"petting":now-state.lastKey<3000?"typing":keyRoot.visible&&now-state.lastMouse<2200?'mouse':"idle";};

  const stare=()=>{
    state.stareManual=performance.now()+4200;};

  const fastForwardToSleep=()=>{
    state.sleepAt=performance.now(),state.lastKey=state.lastMouse=-1000000000;};

  const destroy=()=>{
    destroyed=true,clearInterval(holdTimer),cancelAnimationFrame(frameId),clearTimeout(settleTimer),clearTimeout(layoutBadgeTimer),layoutBadgeEl&&layoutBadgeEl.remove(),cleanupFns.forEach(fn=>fn()),state.chips.forEach(chip=>chip.el.remove()),zzzEl.remove(),renderer.domElement.remove(),outlineTarget.dispose(),outlineMaterial.dispose(),renderer.dispose();};

  return{
    'coats':coats.map(coat=>coat.id),
    'setInput':setInput,
    'setChar':setChar,
    'clearChar':clearChar,
    'tap':tap,
    'setOptions':setOptions,
    'lookAt':lookAt,
    'pause':pause,
    'setSecure':setSecure,
    'releasePet':releasePet,
    'wheel':wheelTurn,
    'mouseMoved':mouseMoved,
    'clear':clear,
    'state':readState,
    'stare':stare,
    'fastForwardToSleep':fastForwardToSleep,
    'destroy':destroy};};
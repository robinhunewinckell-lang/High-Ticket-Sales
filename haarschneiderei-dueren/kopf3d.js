/*
  Schnitt-Planer: 3D-Mann, bei dem oben, Seiten und Bart unabhängig voneinander einstellbar sind.
  Kopf: 3D-Scan "Infinite" von Lee Perry-Smith (ir-ltd.net), Lizenz CC BY 3.0. Namensnennung auf der Seite ist Pflicht.
  Jedes Bild ist der Mittelwert vieler Durchgänge. In jedem Durchgang wachsen neue, hauchdünne Haare, und Licht und Kamera
  stehen minimal anders. So entstehen weiche Schatten und feines Haar wie auf einem Foto.
  Demo lädt three.js und den Scan aus dem Netz. Für die echte Website beides auf den eigenen Server legen (DSGVO).
  Maße: 1 cm = 0,21 Einheiten. x = Seite, y = hoch, z = nach vorn.
*/
window.Kopf3D=async function(canvas,opt){
  var THREE=await import('three'),GL=(await import('three/addons/loaders/GLTFLoader.js')).GLTFLoader;
  var SRC='https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/models/gltf/LeePerrySmith/';
  var tl=new THREE.TextureLoader();tl.setCrossOrigin('anonymous');
  var got=await Promise.all([new GL().loadAsync(SRC+'LeePerrySmith.glb'),tl.loadAsync(SRC+'Map-COL.jpg'),tl.loadAsync(SRC+'Infinite-Level_02_Tangent_SmoothUV.jpg'),tl.loadAsync(SRC+'Map-SPEC.jpg')]);
  var small=opt.small,FR=opt.frames||90,mesh;
  got[0].scene.traverse(function(o){if(o.isMesh)mesh=o});
  got[1].colorSpace=THREE.SRGBColorSpace;got[1].anisotropy=got[2].anisotropy=8;
  var geo=mesh.geometry,P=geo.attributes.position,N=geo.attributes.normal,I=geo.index;
  var R=new THREE.WebGLRenderer({canvas:canvas,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  R.autoClear=false;R.setPixelRatio(1);
  var scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(19,.88,5,60);

  /* ---------- Wo wächst was? ---------- */
  function sm(a,b,x){x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x)}
  var LINE=[[0,2.96],[.28,3.0],[.55,3.02],[.8,2.82],[.98,2.4],[1.1,1.7],[1.17,1.15],[1.3,1.1],[1.42,1.9],[1.75,1.95],[2.0,1.25],[2.25,.45],[2.6,.12],[3.15,.02]];
  function line(a){for(var i=1;i<LINE.length;i++)if(a<=LINE[i][0]){var u=LINE[i-1],v=LINE[i];return u[1]+(v[1]-u[1])*sm(0,1,(a-u[0])/(v[0]-u[0]))}return 0}
  function azi(x,z){return Math.atan2(Math.abs(x),z+.35)}
  function ear(x,y,z){return Math.abs(x)>1.62&&y<1.95&&y>.35&&z<.35&&z>-1}
  function hairMask(x,y,z){if(ear(x,y,z))return 0;return sm(-.14,.16,y-line(azi(x,z)))}
  function beardMask(x,y,z){
    var ax=Math.abs(x),a=azi(x,z);if(a>1.33||y>1.35||y<-1.15||z<-.35)return 0;
    var top=ax<.6?.96-.2*sm(.35,.6,ax):.46+Math.pow((ax-.6)/.95,1.7)*.85,m=sm(0,.26,top-y)*sm(-1.15,-.72,y)*(1-sm(1.2,1.33,a));
    var l=Math.hypot(x/.64,(y-.36)/.2);m*=sm(.9,1.08,l);
    if(ax<.42&&y>.74)m*=1-sm(.76,.88,y);
    if(ax<.07&&y>.5)m*=.6;
    if(ax>.2&&ax<.55&&y<.12&&y>-.12)m*=.7;
    return m;
  }
  var hm=new Float32Array(P.count),bm=new Float32Array(P.count);
  for(var i=0;i<P.count;i++){hm[i]=hairMask(P.getX(i),P.getY(i),P.getZ(i));bm[i]=beardMask(P.getX(i),P.getY(i),P.getZ(i))}
  geo.setAttribute('hm',new THREE.BufferAttribute(hm,1));geo.setAttribute('bm',new THREE.BufferAttribute(bm,1));

  /* ---------- Schattenkarte ---------- */
  var SZ=small?1024:1536,shRT=new THREE.WebGLRenderTarget(SZ,SZ,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  shRT.depthTexture=new THREE.DepthTexture(SZ,SZ,THREE.UnsignedIntType);shRT.depthTexture.minFilter=shRT.depthTexture.magFilter=THREE.NearestFilter;
  var lcam=new THREE.OrthographicCamera(-4.6,4.6,4.6,-4.6,2,22);
  var U={uTop:{value:1.2},uSide:{value:.12},uBeard:{value:0},uFade:{value:1},uF:{value:new THREE.Vector2(2.05,2.8)},uS:{value:new THREE.Vector3(1,0,0)},uCol:{value:new THREE.Color('#3a2517')},
    uPx:{value:.004},uSeed:{value:0},uL:{value:new THREE.Vector3()},uSh:{value:shRT.depthTexture},uShM:{value:new THREE.Matrix4()},uJ:{value:new THREE.Vector2()}};
  /* Fade: fh ist die Höhe am Kopf (hinten läuft die Linie tiefer), 0 = blanke Haut, 1 = volle Seitenlänge */
  var FADE=`
    uniform vec2 uF;
    float linstep(float a,float b,float x){return clamp((x-a)/(b-a),0.,1.);}
    float fadeH(vec3 p){return linstep(uF.x,uF.y,p.y+.62*smoothstep(.1,-1.5,p.z)-.1*smoothstep(.2,1.2,p.z));}
    float sideLenAt(vec3 p,float side,float top,float fade){float f=fadeH(p),ridge=max(side,min(top*.6,.3));return mix(side,ridge*pow(f,2.1),fade);}`;
  /* Bartkontur: klare Wangenlinie, freie Lippen, saubere Halslinie */
  var BEARD=`
    float beardM(vec3 p){
      float ax=abs(p.x),a=atan(ax,p.z+.35);if(p.y>1.45||p.z<-.35||(ax>1.36&&p.z<.66&&p.y>.22))return 0.;
      float top=ax<.62?.93-.1*smoothstep(.3,.62,ax):mix(.80,.5,smoothstep(.62,.8,ax))+pow(max(0.,ax-.62)/.93,1.9)*.95;
      float m=smoothstep(-.06,.13,top-p.y)*smoothstep(0.,.2,p.y-mix(-.95,.12,smoothstep(1.55,.12,p.z)))*(1.-smoothstep(1.06,1.25,a)*smoothstep(1.3,.2,p.y)*.55-smoothstep(1.17,1.27,a)*.45-smoothstep(1.17,1.27,a)*.55*(1.-smoothstep(1.3,.2,p.y)));m*=1.-smoothstep(1.2,1.29,a);
      vec2 l=vec2(p.x/.6,(p.y-.35)/.185);m*=smoothstep(.95,1.06,length(l));
      m*=1.-(1.-smoothstep(.3,.42,ax))*smoothstep(.79,.86,p.y);
      return m;}`;
  var SHADOW=`
    uniform sampler2D uSh;uniform mat4 uShM;uniform vec2 uJ;
    float thick(vec3 w){vec4 c=uShM*vec4(w,1.);vec3 s=c.xyz*.5+.5;return max(0.,s.z-texture2D(uSh,s.xy+uJ).r)*20.;}`;

  /* ---------- Studio: drei Softboxen als Umgebung ---------- */
  var env=new THREE.Scene();env.background=new THREE.Color(.05,.055,.06);
  function box(x,y,z,w,h,c,k){var m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(k),side:THREE.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);env.add(m)}
  box(4,5,7,5,4,'#fff3e6',5);box(-8,2,3,4,6,'#dfe9ff',1.5);box(8,3,-6,3,7,'#ffffff',5);box(-7,4,-7,3,7,'#e8f0ff',6);box(0,-6,3,9,5,'#8a6a55',.5);box(0,9,0,6,6,'#ffffff',2);
  var pm=new THREE.PMREMGenerator(R);scene.environment=pm.fromScene(env,.03).texture;
  var key=new THREE.DirectionalLight('#fff1e2',2.7);scene.add(key);scene.add(key.target);

  /* ---------- Haut ---------- */
  var skin=new THREE.MeshPhysicalMaterial({map:got[1],normalMap:got[2],normalScale:new THREE.Vector2(.85,.85),roughness:.5,roughnessMap:null,envMapIntensity:.62,specularIntensity:.75});
  skin.onBeforeCompile=function(s){
    Object.assign(s.uniforms,U);s.uniforms.uSpec={value:got[3]};
    s.vertexShader='attribute float hm,bm;varying float vH,vB;varying vec3 vO,vWp;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvH=hm;vB=bm;vO=position;vWp=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader='float hairAmt=0.;varying float vH,vB;varying vec3 vO,vWp;uniform vec3 uCol;uniform sampler2D uSpec;uniform float uTop,uSide,uBeard,uFade;'+SHADOW+FADE+BEARD+`
      float h31(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
      float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
      `+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      {float lg=dot(diffuseColor.rgb,vec3(.3,.59,.11));diffuseColor.rgb=mix(vec3(lg)*vec3(1.16,.97,.84),diffuseColor.rgb,.62);}
      diffuseColor.rgb*=.93+.14*n3(vO*26.);
      float upper=smoothstep(2.45,3.2,vO.y+.2*smoothstep(.6,1.8,vO.z));
      float soft=clamp((vH-.5)*1.6+.5+(n3(vO*9.)-.5)*.7,0.,1.);
      float sl=sideLenAt(vO,uSide,uTop,uFade);
      float fq=fadeH(vO);float sideAmt=mix(.1+.86*(1.-exp(-sl*17.)),.03+.9*pow(fq,1.35),uFade);sideAmt*=.9+.2*n3(vO*60.);
      float topAmt=clamp(.45+uTop*2.,0.,.97);
      float amt=mix(sideAmt,topAmt,upper)*soft;
      float bAmt=clamp(uBeard*26.,0.,1.)*clamp(.3+uBeard*3.2,0.,.95)*beardM(vO+(n3(vO*40.)-.5)*.03)*(.93+.14*n3(vO*55.));
      hairAmt=clamp(max(amt,bAmt),0.,.97);
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(uCol*.4,diffuseColor.rgb*uCol*2.,.3),hairAmt);`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(.62,.36,texture2D(uSpec,vMapUv).g),1.,hairAmt);')
      .replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\nmaterial.specularColor*=1.-hairAmt;')
      .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      float tk=thick(vWp+normalize(vWp-vec3(0.,1.2,-.2))*.03);float sd=exp(-max(0.,tk-.05)*4.5);
      vec3 sc=pow(vec3(sd),vec3(.78,.98,1.04));
      reflectedLight.directDiffuse*=sc;reflectedLight.directSpecular*=sd;
      reflectedLight.indirectDiffuse*=mix(.45,1.,sqrt(sd));reflectedLight.indirectSpecular*=mix(.5,1.,sd);
      /* Licht, das durch die Haut schimmert */
      float nl=dot(normal,directLight.direction);
      reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.28,.075,.035)*smoothstep(-.35,.05,nl)*(1.-smoothstep(.05,.5,nl))*sd*(1.-hairAmt)*.8;`);
  };
  mesh.material=skin;scene.add(got[0].scene);

  /* ---------- Schwarzer Umhang mit heller Halskrause ---------- */
  var cloth=new THREE.MeshStandardMaterial({color:'#131416',roughness:.9,side:THREE.DoubleSide,envMapIntensity:.5});
  cloth.onBeforeCompile=function(s){
    Object.assign(s.uniforms,U);
    s.vertexShader='varying vec3 vO,vWp;\n'+s.vertexShader.replace('#include <begin_vertex>','vec3 transformed=position+normal*(.09+.07*smoothstep(-1.9,-3.2,position.y)*(1.+sin(position.x*4.+sin(position.z*3.)*1.4)*.8));vO=position;vWp=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader='varying vec3 vO,vWp;'+SHADOW+'\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float nl0=-1.5-.2*vO.z-.03*abs(vO.x);if(vO.y>nl0)discard;
      if(vO.y>nl0-.2)diffuseColor.rgb=vec3(.62,.61,.58);
      diffuseColor.rgb*=.9+.2*fract(sin(dot(floor(vO.xy*90.),vec2(12.9,78.2)))*43758.5);`)
      .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nfloat sd=exp(-max(0.,thick(vWp)-.16)*4.);reflectedLight.directDiffuse*=sd;reflectedLight.directSpecular*=sd;');
  };
  var cape=new THREE.Mesh(geo,cloth);mesh.add(cape);

  /* ---------- Hintergrund ---------- */
  var bg=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({depthTest:false,depthWrite:false,vertexShader:'varying vec2 v;void main(){v=position.xy;gl_Position=vec4(position.xy,.9999,1.);}',
    fragmentShader:'varying vec2 v;void main(){float d=length((v-vec2(.12,.12))*vec2(.8,.72));vec3 c=mix(vec3(.23,.235,.225),vec3(.035,.037,.04),smoothstep(0.,1.15,d));gl_FragColor=vec4(c,1.);}'}));
  bg.frustumCulled=false;bg.renderOrder=-10;scene.add(bg);

  /* ---------- Haarwurzeln ---------- */
  var seed=1234567;function rnd(){seed=(seed*16807)%2147483647;return seed/2147483647}
  function roots(mask,count){
    var tri=[],sum=0,a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),q=new THREE.Vector3(),w=new THREE.Vector3();
    for(var i=0;i<I.count;i+=3){
      var A=I.getX(i),B=I.getX(i+1),C=I.getX(i+2);a.fromBufferAttribute(P,A);b.fromBufferAttribute(P,B);c.fromBufferAttribute(P,C);
      if(Math.max(mask(a.x,a.y,a.z),mask(b.x,b.y,b.z),mask(c.x,c.y,c.z))<=0)continue;
      q.subVectors(b,a);w.subVectors(c,a);sum+=q.cross(w).length();tri.push([A,B,C,sum]);
    }
    var pos=new Float32Array(count*3),nor=new Float32Array(count*3),r=new Float32Array(count*4),n=0,guard=0;
    while(n<count&&guard++<count*14){
      var t=rnd()*sum,lo=0,hi=tri.length-1;while(lo<hi){var m=lo+hi>>1;if(tri[m][3]<t)lo=m+1;else hi=m}
      var T=tri[lo],u=rnd(),v=rnd();if(u+v>1){u=1-u;v=1-v}var k=1-u-v;
      var x=P.getX(T[0])*k+P.getX(T[1])*u+P.getX(T[2])*v,y=P.getY(T[0])*k+P.getY(T[1])*u+P.getY(T[2])*v,z=P.getZ(T[0])*k+P.getZ(T[1])*u+P.getZ(T[2])*v;
      if(rnd()>mask(x,y,z))continue;
      pos.set([x,y,z],n*3);nor.set([N.getX(T[0])*k+N.getX(T[1])*u+N.getX(T[2])*v,N.getY(T[0])*k+N.getY(T[1])*u+N.getY(T[2])*v,N.getZ(T[0])*k+N.getZ(T[1])*u+N.getZ(T[2])*v],n*3);
      r.set([rnd(),rnd(),rnd(),y-line(azi(x,z))],n*4);n++;
    }
    return{pos:pos,nor:nor,r:r,n:n};
  }

  /* ---------- Wachstum: jedes Haar folgt teils seinem eigenen Weg, teils dem seiner Strähne ---------- */
  var GROW=`
    attribute vec3 iP,iN;attribute vec4 iR;
    uniform float uTop,uSide,uBeard,uFade,uPx,uSeed;uniform vec3 uS;`+FADE+BEARD+`
    varying vec3 vT,vNr,vWp,vV;varying float vt,vR,vTopn;
    float h11(float n){return fract(sin(n)*43758.5453);}
    vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
    vec3 wob(vec3 p){return vec3(sin(p.y*2.1+p.z*3.3+1.),sin(p.z*2.7+p.x*2.3),sin(p.x*3.1+p.y*1.7+2.))+.5*vec3(sin(p.z*6.3+p.y*4.1),sin(p.x*5.7+p.z*5.1),sin(p.y*6.9+p.x*4.7));}
    vec3 skC(){return vec3(0.,2.2,.11);}
    vec3 skR(vec3 p){float nk=smoothstep(1.9,.3,p.y);return vec3(1.64,p.y>2.2?1.78:3.6,2.07)*vec3(1.-.2*nk,1.,p.z<0.?1.-.32*nk:1.);}
    vec3 skull(vec3 p,float o){vec3 r=skR(p)+o,d=(p-skC())/r,a=pow(abs(d)+1e-4,vec3(2.6));float l=pow(a.x+a.y+a.z,1./2.6);return l<1.?skC()+d/l*r:p;}
    vec3 skN(vec3 p){vec3 r=skR(p),d=(p-skC())/r;return normalize(sign(d)*pow(abs(d)+1e-4,vec3(1.6))/r);}
    float topness(vec3 p){return smoothstep(2.5,3.3,p.y+.28*smoothstep(.5,1.8,p.z));}
    /* q: Zufall des Haars, lay: Höhe der Haarschicht */
    void path(vec3 r0,vec3 n,vec3 q,float hw,float steps,float len,float lay,out vec3 p,out vec3 d){
      p=r0;float up=topness(r0);
      #ifdef BEARD
        float mus=(1.-smoothstep(.66,.8,abs(r0.x)))*smoothstep(.42,.52,r0.y);
        vec3 comb=normalize(vec3(-r0.x*.12,-1.,.16)+n*.3);comb=mix(comb,normalize(vec3((r0.x<0.?-1.:1.)*.95,-.7,.22)),mus);
        comb+=wob(r0*2.2)*.045+(q-.5)*.15;comb=normalize(mix(comb,vec3(-r0.x*.28,-1.,.05),(1.-mus)*smoothstep(.2,.7,uBeard)));float grav=.5,stiff=.34;d=normalize(n*.6+comb);
      #else
        float s=r0.x<-.6+.06*sin(r0.z*5.)?-1.:1.;
        vec3 cS=vec3(s>0.?1.:-.75,s>0.?.12:-.9,s>0.?-.5:-.35),cU=vec3(r0.x*.1+.1,.9,-.85),cF=vec3(r0.x*.1+.16,-.12,1.);
        vec3 cT=normalize(cS*uS.x+cU*uS.y+cF*uS.z);
        vec3 comb=normalize(mix(vec3(r0.x*.1,-1.,r0.z>.3?-.08:-.2),cT,up));
        comb=normalize(mix(comb,normalize(vec3(r0.x*.25+.15,-.8,-.5)),smoothstep(-.25,-1.2,r0.z)*(1.-.35*up)));
        float messy=mix(.07,.2,up);
        comb+=wob(r0*1.25)*messy+(q-.5)*messy*1.15;
        float front=smoothstep(.7,1.7,r0.z);
        float lift=mix(.4,mix(.62+.75*front*(1.-uS.z),1.2,uS.y),up);
        float grav=mix(.35,mix(.42,.2,uS.y),up),stiff=mix(.24,.2,up),hug=mix(.95,mix(.92-.3*front*uS.x,.25,uS.y),up);
        d=normalize(n*lift+comb*.75);
      #endif
      float st=len/float(SEG);
      for(int i=0;i<SEG;i++){
        if(float(i)>=steps-.001)break;
        float u=float(i)/float(SEG);vec3 c=comb;
        #ifndef BEARD
          vec3 en=skN(p);
          c=mix(c,vec3(c.x*.4,-.75,c.z*.3),(uS.x*.8+uS.z*.45)*up*smoothstep(.4,1.,u)*smoothstep(.5,1.6,len));
          float over=smoothstep(.95,1.6,abs(p.x))*(1.-uS.y*.6)*up;c=mix(c,vec3(p.x*-.12,-1.,-.15),over);
          c-=en*max(-.25,dot(c,en))*hug;
        #endif
        d=normalize(d+(c-d)*stiff+vec3(0.,-grav*st*(1.+1.5*u),0.));
        #ifndef BEARD
          d=normalize(mix(d,vec3(d.x*.2,-1.,d.z*.4),over*.4));
        #endif
        p+=d*st;
        #ifndef BEARD
          p=skull(p,.004+lay*smoothstep(0.,.4,u));
        #endif
      }
    }
    float hlen(vec3 r0,float w,float rr){
      #ifdef BEARD
        float l=uBeard*(.9+.14*rr)*mix(.07,1.,smoothstep(1.2,-.1,r0.y))*mix(.5,1.,smoothstep(1.45,.6,abs(r0.x)))*mix(.16,1.,smoothstep(1.24,.8,atan(abs(r0.x),r0.z+.35)));l=min(l,mix(.07,9.,smoothstep(1.15,.55,r0.y)));l*=mix(.25,1.,smoothstep(0.,.45,r0.y-mix(-.95,.12,smoothstep(1.55,.12,r0.z))+.35*smoothstep(.9,1.7,r0.z)));l*=mix(.6,1.,smoothstep(-1.,-.6,r0.y));l*=step(.02+.9*rr*.35,beardM(r0));
        float mus=(1.-smoothstep(.66,.8,abs(r0.x)))*smoothstep(.42,.52,r0.y);return mix(l,min(l,.085+.03*rr+uBeard*.09),mus);
      #else
        float up=topness(r0);
        float sl=sideLenAt(r0,uSide,uTop,uFade);
        float tl=uTop*mix(.55,1.,smoothstep(-1.6,1.1,r0.z));
        tl*=mix(1.,r0.x<-.6?.38:1.,uS.x);
        tl=mix(tl,min(tl,max(.3+uTop*.3,(1.75-r0.x)*1.15)),uS.x*step(-.6,r0.x));
        tl*=1.-uS.y*(.45*smoothstep(.5,1.45,abs(r0.x))+.06);
        tl*=1.-uS.z*.3*smoothstep(.3,-1.,r0.z);
        tl*=mix(1.,smoothstep(0.,.9,up)*.75+.25,uFade);
        /* im Fade stehen unten nur einzelne Stoppeln, nach oben wird es dicht */
        float dens=smoothstep(.02,.85,fadeH(r0));if(h11(iR.y*531.7+iR.z*77.1+uSeed)>mix(1.,dens,uFade*(1.-smoothstep(.1,.6,up))))return 0.;
        return mix(sl,max(tl,sl),pow(up,mix(1.3,2.1,uFade)))*(.8+.28*rr)*mix(.45,1.,smoothstep(-.05,.5,w+.2*rr));
      #endif
    }`;
  var VERT=GROW+`
    void main(){
      float id=iR.z*917.3+uSeed*7.77;vec3 q=vec3(h11(id),h11(id+3.1),h11(id+8.7)),q2=vec3(h11(id+12.3),h11(id+21.9),h11(id+33.3));
      vec3 n=normalize(iN),tg=normalize(cross(n,vec3(.13,.31,1.))),bt=cross(n,tg);
      vec3 r0=iP+(tg*(q2.x-.5)+bt*(q2.y-.5))*.09;
      float stray=step(.955,q2.z),steps=position.y*float(SEG);
      #ifdef BEARD
        float cs=.11,cl=.22*smoothstep(.12,.5,uBeard);stray=step(.992,q2.z);
      #else
        float cs=.2,cl=mix(.15,.8,topness(r0))*smoothstep(.12,.7,uTop);
      #endif
      vec3 cell=floor(r0/cs),cr=h33(cell+3.),gr=(cell+.5+(cr-.5)*.5)*cs;
      #ifndef BEARD
        vec3 gn=skN(gr);gr=mix(skull(gr,0.),r0,.25);
      #else
        vec3 gn=n;gr=mix(gr,r0,.35);
      #endif
      float len=hlen(r0,iR.w,q.x)*(1.+stray*.15);
      float lay=min(.2,.004+len*.1)*q2.x*(.6+.8*cr.x);
      vec3 p,d,gp,gd;path(r0,n,stray>.5?q*2.2-.6:q,0.,steps,len,lay,p,d);
      if(cl>.01&&stray<.5){path(gr,gn,cr*1.5-.25,0.,steps,len*(.92+.16*cr.y),min(.2,.02+len*.1)*(.15+.85*cr.x),gp,gd);
        float k=cl*smoothstep(.05,.85,position.y);vec3 off=(q-.5)*cs*.55;p=mix(p,gp+off,k);d=normalize(mix(d,gd,k));}
      #ifdef BEARD
        /* Trimmen: nichts steht über die runde Bartform hinaus */
        {vec3 ec=vec3(0.,.6,.5),er=vec3(1.44+.2*uBeard,1.62+.86*uBeard,2.02+.42*uBeard),ed=(p-ec)/er,ea=pow(abs(ed)+1e-4,vec3(2.4));float el=pow(ea.x+ea.y+ea.z,1./2.4);if(el>1.)p=mix(p,ec+ed/el*er,smoothstep(.05,.2,uBeard));}
      #endif
      vt=position.y;vR=q.z*.7+cr.z*.3;vTopn=topness(r0);
      vec4 mv=modelViewMatrix*vec4(p,1.);vec3 t=normalize(mat3(modelViewMatrix)*d);vT=t;vNr=normalize(mat3(modelViewMatrix)*n);vWp=(modelMatrix*vec4(p,1.)).xyz;vV=mv.xyz;
      #ifdef SHADOW
        vec3 side=normalize(cross(t,vec3(0.,0.,1.))+1e-5);float w=WID*1.9;
      #else
        vec3 side=normalize(cross(t,normalize(mv.xyz))+1e-5);float w=max(WID*(.65+.7*q.y),uPx*-mv.z);
      #endif
      w*=1.-.8*position.y*position.y;if(len<.004)w=0.;
      mv.xyz+=side*position.x*w;gl_Position=projectionMatrix*mv;if(len<.004)gl_Position=vec4(9.,9.,9.,1.);
    }`;
  var FRAG=SHADOW+`
    uniform vec3 uCol,uL;varying vec3 vT,vNr,vWp,vV;varying float vt,vR,vTopn;
    float lobe(vec3 T,vec3 L,vec3 V,float e){vec3 H=normalize(L+V);float x=dot(T,H);return pow(sqrt(max(0.,1.-x*x)),e);}
    void main(){
      vec3 T=normalize(vT),V=normalize(-vV),N=normalize(vNr);
      vec3 L1=normalize((viewMatrix*vec4(uL,0.)).xyz),L2=normalize((viewMatrix*vec4(.75,.35,-.6,0.)).xyz),L3=normalize((viewMatrix*vec4(-.7,.45,-.62,0.)).xyz);
      float tk=thick(vWp),s=exp(-max(0.,tk-.03)*7.),amb=mix(.22,1.,exp(-tk*2.2));
      vec3 base=uCol*(.3+1.3*vR);base=mix(base,base*vec3(1.35,1.18,1.05),vt*.35);
      float df=sqrt(max(0.,1.-pow(dot(T,L1),2.)));
      vec3 c=base*(.30*amb*(.65+.35*N.y)+1.15*df*s);
      c+=(vec3(.05)+uCol*.2)*lobe(normalize(T+N*(.07+.13*(vR-.5))),L1,V,110.)*s*1.1;
      c+=uCol*1.1*lobe(normalize(T-N*(.13+.1*vR)),L1,V,24.)*s*.5;
      c+=(vec3(.06)+uCol*.9)*lobe(T,L2,V,26.)*clamp(dot(N,L2)+.25,0.,1.)*.8*amb;
      c+=(vec3(.07)+uCol*.9)*lobe(T,L3,V,26.)*clamp(dot(N,L3)+.25,0.,1.)*.9*amb;
      gl_FragColor=vec4(c,1.);
    }`;
  var hairs=[];
  function hair(data,seg,wid,beard){
    var g=new THREE.InstancedBufferGeometry(),v=[],ix=[];
    for(var i=0;i<=seg;i++){v.push(-1,i/seg,0,1,i/seg,0);if(i<seg)ix.push(i*2,i*2+1,i*2+2,i*2+1,i*2+3,i*2+2)}
    g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setIndex(ix);
    g.setAttribute('iP',new THREE.InstancedBufferAttribute(data.pos,3));g.setAttribute('iN',new THREE.InstancedBufferAttribute(data.nor,3));g.setAttribute('iR',new THREE.InstancedBufferAttribute(data.r,4));g.instanceCount=data.n;
    var def={SEG:seg,WID:wid.toFixed(5)};if(beard)def.BEARD=1;
    var m=new THREE.Mesh(g,new THREE.ShaderMaterial({uniforms:U,vertexShader:VERT,fragmentShader:FRAG,defines:def,side:THREE.DoubleSide}));
    m.userData.main=m.material;m.userData.shadow=new THREE.ShaderMaterial({uniforms:U,vertexShader:VERT,fragmentShader:'void main(){gl_FragColor=vec4(1.);}',defines:Object.assign({SHADOW:1},def),side:THREE.DoubleSide,colorWrite:false});
    m.frustumCulled=false;mesh.add(m);hairs.push(m);return m;
  }
  hair(roots(hairMask,small?16000:30000),14,.0042,false);
  var beardMesh=hair(roots(beardMask,small?7000:12000),6,.0038,true);
  var headDepth=new THREE.MeshBasicMaterial({colorWrite:false});

  /* ---------- Mitteln und Ausgeben ---------- */
  var HF=THREE.HalfFloatType,o={type:HF,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false},rt=new THREE.WebGLRenderTarget(4,4,{type:HF,samples:4}),A=new THREE.WebGLRenderTarget(4,4,o),B=new THREE.WebGLRenderTarget(4,4,o);
  var qs=new THREE.Scene(),qc=new THREE.OrthographicCamera(-1,1,1,-1,0,1),VS='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
  var mixM=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{a:{value:null},b:{value:null},w:{value:1}},vertexShader:VS,fragmentShader:'varying vec2 v;uniform sampler2D a,b;uniform float w;void main(){gl_FragColor=vec4(mix(texture2D(a,v).rgb,min(texture2D(b,v).rgb,vec3(6.)),w),1.);}'});
  var outM=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{a:{value:null}},vertexShader:VS,fragmentShader:`varying vec2 v;uniform sampler2D a;
    float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    void main(){vec3 c=texture2D(a,v).rgb;float g=dot(c,vec3(.3,.59,.11));c=mix(vec3(g),c,.9);
      c*=1.-.28*dot(v-.5,v-.5)*2.;c=pow(aces(c*.92),vec3(1./2.2));c+=(h(gl_FragCoord.xy)-.5)*.018;gl_FragColor=vec4(c,1.);}`});
  var quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mixM);quad.frustumCulled=false;qs.add(quad);

  var cur=null,n=0,W=0,H=0,yaw=opt.yaw||0,tYaw=yaw,vis=true,raf=0,L=new THREE.Vector3(),tmp=new THREE.Vector3();
  function J(a){return(Math.random()-.5)*a}
  function size(){
    var d=Math.min(devicePixelRatio||1,2),w=canvas.clientWidth*d,h=canvas.clientHeight*d;if(!w||!h)return;
    var k=Math.min(1,(small?900:1150)/Math.max(w,h));w=Math.round(w*k);h=Math.round(h*k);if(w===W&&h===H)return;W=w;H=h;
    R.setSize(W,H,false);rt.setSize(W,H);A.setSize(W,H);B.setSize(W,H);cam.aspect=W/H;U.uPx.value=Math.tan(cam.fov*Math.PI/360)/H*.62;n=0;
  }
  function pass(){
    L.set(.42+J(.34),.62+J(.3),.8+J(.2)).normalize();U.uL.value.copy(L);key.position.copy(L).multiplyScalar(12);
    lcam.position.copy(L).multiplyScalar(12).add(tmp.set(0,.6,0));lcam.lookAt(0,.6,0);lcam.updateMatrixWorld();lcam.updateProjectionMatrix();
    U.uShM.value.multiplyMatrices(lcam.projectionMatrix,lcam.matrixWorldInverse.copy(lcam.matrixWorld).invert());
    U.uJ.value.set(J(3)/SZ,J(3)/SZ);U.uSeed.value=(n%3)*1.731;
    beardMesh.visible=U.uBeard.value>.003;
    got[0].scene.rotation.y=-yaw; /* Kopf dreht sich, das Studiolicht bleibt stehen */
    /* 1. Schatten */
    hairs.forEach(function(m){m.material=m.userData.shadow});mesh.material=headDepth;cape.visible=bg.visible=false;
    R.setRenderTarget(shRT);R.clear();R.render(scene,lcam);
    hairs.forEach(function(m){m.material=m.userData.main});mesh.material=skin;cape.visible=bg.visible=true;
    /* 2. Bild, Kamera minimal verwackelt: glatte Kanten und leichte Tiefenunschärfe */
    var r=26.5;var ap=.16;cam.position.set(J(ap),1.9+J(ap),r);cam.lookAt(0,1.15,1.5);cam.updateMatrixWorld();cam.setViewOffset(W,H,J(1),J(1),W,H);
    R.setRenderTarget(rt);R.clear();R.render(scene,cam);
    /* 3. Mitteln */
    quad.material=mixM;mixM.uniforms.a.value=A.texture;mixM.uniforms.b.value=rt.texture;mixM.uniforms.w.value=1/(n+1);R.setRenderTarget(B);R.render(qs,qc);var t=A;A=B;B=t;n++;
  }
  function show(){quad.material=outM;outM.uniforms.a.value=A.texture;R.setRenderTarget(null);R.render(qs,qc)}
  function pull(e){
    var s=opt.read(),w={uTop:s.oben*.21,uSide:s.seiten*.021,uBeard:s.bart*.021,uFade:s.fade?1:0},ch=false;
    /* 1 = Low, 2 = Mid, 3 = High: von blanker Haut bis volle Länge */
    if(s.fade){var fw=[[1.3,2.75],[1.72,3.0],[2.12,3.2]][s.fade-1],fv=U.uF.value;[['x',0],['y',1]].forEach(function(a){var c=fv[a[0]],g=fw[a[1]];if(c!==g){var v=c+(g-c)*e;if(Math.abs(v-g)<.004)v=g;fv[a[0]]=v;ch=true}})}
    Object.keys(w).forEach(function(k){var c=U[k].value;if(c===w[k])return;var v=c+(w[k]-c)*e;if(Math.abs(v-w[k])<.0015)v=w[k];U[k].value=v;ch=true});
    for(var i=0;i<3;i++){var g=s.stil===i?1:0,c=U.uS.value.getComponent(i);if(c!==g){var v=c+(g-c)*e;if(Math.abs(v-g)<.015)v=g;U.uS.value.setComponent(i,v);ch=true}}
    var col=new THREE.Color(s.farbe);if(!U.uCol.value.equals(col)){U.uCol.value.lerp(col,e);if(Math.abs(U.uCol.value.r-col.r)+Math.abs(U.uCol.value.g-col.g)+Math.abs(U.uCol.value.b-col.b)<.004)U.uCol.value.copy(col);ch=true}
    var dy=tYaw-yaw;if(dy){yaw=Math.abs(dy)<.002?tYaw:yaw+dy*.18;ch=true}
    if(ch)n=0;return ch;
  }
  function frame(){raf=0;size();var ch=pull(.28);if(W&&n<FR){var k=small?1:ch?2:3;while(k--&&n<FR)pass();show()}if(vis&&(n<FR||ch))raf=requestAnimationFrame(frame)}
  function kick(){if(!raf)raf=requestAnimationFrame(frame)}
  if('ResizeObserver'in window)new ResizeObserver(kick).observe(canvas);
  if('IntersectionObserver'in window)new IntersectionObserver(function(e){vis=e[e.length-1].isIntersecting;if(vis)kick()}).observe(canvas);
  pull(1);size();kick();
  return{
    update:kick,
    turn:function(a){tYaw=a+Math.round((yaw-a)/(2*Math.PI))*2*Math.PI;kick()},
    drag:function(dx){tYaw-=dx*.009;kick()},
    now:function(a){if(a!=null)yaw=tYaw=a;size();pull(1);n=0;while(n<FR)pass();show()},
    snap:function(w){var c=document.createElement('canvas');c.width=w;c.height=Math.round(w*H/W);c.getContext('2d').drawImage(canvas,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.82)}
  };
};

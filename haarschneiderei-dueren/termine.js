/*
  Gemeinsamer Terminspeicher für Website (index.html) und Salon-Kalender (termine.html).
  DEMO: Alles liegt nur im Browser dieses Geräts (localStorage), nichts wird verschickt.
  ANNAHMEN, mit dem Inhaber klären: Anzahl Stühle, Dauer je Leistung.
*/
(function(){
  var KEY='haarschneiderei-termine-demo-v2',mem=null;
  var CHAIRS=['Stuhl 1','Stuhl 2','Stuhl 3'];
  var DUR={'Schnitt':30,'Bart':30,'Schnitt mit Bart':60,'Waschen und Schnitt':60,'Styling':30,'Erst beraten lassen':30};
  /* Echte Öffnungszeiten in Minuten ab 0 Uhr, 0 = Sonntag */
  var OPEN={0:null,1:[510,1140],2:[510,1140],3:[510,1140],4:[510,1140],5:[510,1140],6:[510,1020]};
  var DAYS=['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];

  function pad(n){return String(n).padStart(2,'0')}
  function ymd(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
  function parse(s){var p=s.split('-').map(Number);return new Date(p[0],p[1]-1,p[2])}
  function shift(s,n){var d=parse(s);d.setDate(d.getDate()+n);return ymd(d)}
  function fmt(m){return Math.floor(m/60)+':'+pad(m%60)}
  function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
  function hours(date){return OPEN[parse(date).getDay()]}

  function raw(){try{return localStorage.getItem(KEY)}catch(e){return mem}}
  function save(list){var s=JSON.stringify(list);mem=s;try{localStorage.setItem(KEY,s)}catch(e){}}
  function seed(){
    var names=['Beispiel Ada','Beispiel Ben','Beispiel Cem','Beispiel Dana','Beispiel Emil','Beispiel Finn','Beispiel Gül','Beispiel Hanna','Beispiel Ivo','Beispiel Jana'];
    var wer=['Herren','Herren','Damen','Herren','Kinder'],was=['Schnitt','Schnitt mit Bart','Waschen und Schnitt','Schnitt','Bart','Styling'];
    var r=7,list=[],today=ymd(new Date());
    function rnd(){r=(r*16807)%2147483647;return r/2147483647}
    for(var i=0;i<12;i++){
      var date=shift(today,i),o=hours(date);if(!o)continue;
      CHAIRS.forEach(function(c,ch){
        for(var m=o[0];m<o[1];){
          var w=was[Math.floor(rnd()*was.length)],d=DUR[w];
          if(rnd()<(i<2?.66:.48)&&m+d<=o[1]){
            list.push({id:'b'+i+'-'+ch+'-'+m,date:date,start:m,dur:d,chair:ch,wer:/Bart/.test(w)?'Herren':wer[Math.floor(rnd()*5)],was:w,name:names[Math.floor(rnd()*10)],fon:'',wunsch:'',status:'ok',src:'Telefon'});
            m+=d;
          } else m+=30;
        }
      });
    }
    return list;
  }
  function load(){
    try{var l=JSON.parse(raw());if(Array.isArray(l))return l}catch(e){}
    var s=seed();save(s);return s;
  }
  /* Ersten freien Stuhl finden, sonst -1 */
  function chair(date,start,dur,ignore,only){
    var l=load();
    for(var c=0;c<CHAIRS.length;c++){
      if(only!=null&&only!==c)continue;
      if(!l.some(function(t){return t.id!==ignore&&t.status!=='weg'&&t.date===date&&t.chair===c&&start<t.start+t.dur&&t.start<start+dur}))return c;
    }
    return -1;
  }
  window.HS={
    CHAIRS:CHAIRS,DUR:DUR,OPEN:OPEN,DAYS:DAYS,ymd:ymd,parse:parse,shift:shift,fmt:fmt,hours:hours,load:load,chair:chair,
    add:function(t){t.id=uid();var l=load();l.push(t);save(l);return t},
    update:function(id,p){var l=load();l.forEach(function(t){if(t.id===id)Object.assign(t,p)});save(l)},
    remove:function(id){save(load().filter(function(t){return t.id!==id}))},
    get:function(id){return load().find(function(t){return t.id===id})},
    reset:function(){save(seed())},
    onChange:function(fn){
      var last=raw();
      function check(){var n=raw();if(n!==last){last=n;fn()}}
      addEventListener('storage',check);setInterval(check,1000);
    }
  };
  load();
})();

// Isolated source-level regression tests, not a browser or WebGL test.
async function run(source) {
  const check=(x,m)=>{if(!x)throw Error(m)};
  const cut=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+1);check(i>=0&&j>=0,"Missing source boundary "+a);return source.slice(i,j)};
  const results=[];
  const test=async(name,fn)=>{try{await fn();results.push({name,pass:true})}catch(e){results.push({name,pass:false,error:String(e)})}};
  const cards=()=>{
    const jobs=[],C={sides:{}},reduceMotion=false,esc=String;
    const cardImage=()=>new Promise(r=>jobs.push(r)),plainFace=(t,p)=>t+":"+p?.name;
    const document={createElement:()=>({getContext:()=>({drawImage(){}}),setAttribute(){}})};
    const code=cut(source.includes("const faceRequests")?"const faceRequests =":"async function dealFace","/* Tonight's posted lineups");
    const show=new Function("C","reduceMotion","esc","cardImage","plainFace","document","setTimeout",code+";return showCard")(C,reduceMotion,esc,cardImage,plainFace,document,()=>0);
    const make=(team,names,shared)=>{
      const caption=shared?.caption||{innerHTML:""},inner=shared?.inner||{style:{value:"",setProperty(k,v){this.value=v}}};
      const faces=[0,1].map(()=>({dataset:{},isConnected:true,writes:0,replaceChildren(){this.writes++}}));
      const pips=names.map(()=>({setAttribute(k,v){this.current=v}}));
      const side={team,players:names.map(name=>({name,position:"C"})),slot:{querySelector:()=>caption,querySelectorAll:()=>pips},inner,faces,front:0,flip:0,index:0,caption};
      C.sides.czech=side;return side;
    };return {jobs,show,make};
  };
  await test("Old game cannot overwrite caption",async()=>{
    const h=cards(),a=h.make("A",["Old"]),p=h.show("czech",0,false);a.faces.forEach(f=>f.isConnected=false);
    const b=h.make("B",["New"],a),q=h.show("czech",0,false);check(b.caption.innerHTML.includes("New"),"new caption delayed");
    h.jobs[1]({});await q;h.jobs[0]({});await p;check(b.caption.innerHTML.includes("New")&&a.faces[0].writes===0,"stale completion");
  });
  await test("Old game cannot flip current card",async()=>{
    const h=cards(),a=h.make("A",["Old","Old2"]),p=h.show("czech",1);a.faces.forEach(f=>f.isConnected=false);
    const b=h.make("B",["New"],a);b.inner.style.value="0deg";const q=h.show("czech",0,false);
    h.jobs[1]({});await q;h.jobs[0]({});await p;check(b.inner.style.value==="0deg","stale flip");
  });
  await test("Three rapid card picks retain latest face and caption",async()=>{
    const h=cards(),a=h.make("A",["One","Two","Three"]);const p=h.show("czech",0,false),q=h.show("czech",1),r=h.show("czech",2);
    h.jobs[2]({});await r;h.jobs[0]({});await p;h.jobs[1]({});await q;
    check(a.caption.innerHTML.includes("Three")&&a.front===0&&a.faces[0].writes===1,"stale card request");
  });
  const selection=(url)=>{
    const A={data:null,key:null,picked:false,demo:false,mode:"public",camera:"ice",spotlight:null,near:true,token:0},L={choice:null},C={sig:""},calls={mount:0,picker:[],side:0};
    const location={href:url,search:new URL(url).search},history={state:null,replaceState(s,t,u){location.href=String(u);location.search=new URL(u).search}};
    const window={listeners:{},addEventListener(k,f){this.listeners[k]=f}},game=()=>A.data?.games.find(g=>g.key===A.key)||null;
    const no=()=>{},renderSide=()=>calls.side++,renderCardsPicker=()=>calls.picker.push(game()?.key),setMode=m=>A.mode=m,mountCarbon=()=>calls.mount++;
    const code=cut(source.includes("let linkedGame")?"let linkedGame =":"const linkedGame =","/* ---------- Cameras ---------- */")+cut("function mount() {","window.addEventListener('elh:arena-select'");
    const api=new Function("A","L","C","location","history","window","game","renderPicker","renderSide","updateCams","renderHint","renderCardsPicker","setMode","showMsg","teardown","mountCarbon","mountDemo","URL","URLSearchParams",code+";return {select,mount}")(A,L,C,location,history,window,game,no,renderSide,no,no,renderCardsPicker,setMode,no,no,mountCarbon,no,URL,URLSearchParams);
    return {A,L,calls,location,...api,feed:(games,nextKey,feed="ok")=>window.listeners["elh:arena-data"]({detail:{games,nextKey,feed}})};
  };
  const a={key:"lg-1",opponent:"USA",czech:[{name:"A",position:"C"}],away:[]},b={key:"lg-2",opponent:"USA",czech:[{name:"B",position:"C"}],away:[]};
  const hub="https://example.test/hub";
  await test("Deep link survives loading; repeated opponent restores exact game ID",()=>{const h=selection(hub+"?game=lg-2&x=1#arena");h.feed([],null,"loading");check(h.location.search.includes("lg-2"),"loading erased link");h.feed([a,b],a.key);check(h.A.key===b.key&&h.A.picked,"wrong game")});
  await test("Selection updates URL and card picker, clears override and spotlight",()=>{const h=selection(hub+"?x=1#arena");h.feed([a,b],a.key);h.L.choice="other";h.A.spotlight={name:"A"};h.select(b.key,true);check(h.A.key===b.key&&h.L.choice===null&&h.A.spotlight===null,"stale selection");check(h.calls.picker.at(-1)===b.key&&h.location.search.includes("game=lg-2")&&h.location.search.includes("x=1")&&h.location.href.endsWith("#arena"),"wrong link/picker");h.select(a.key,true);check(h.calls.picker.at(-1)===a.key,"stale picker")});
  await test("Removed game corrects URL",()=>{const h=selection(hub+"?game=lg-2");h.feed([a,b],a.key);h.feed([a],a.key);check(h.A.key===a.key&&h.location.search.includes("lg-1"),"stale URL")});
  await test("Invalid initial link resolves to available game",()=>{const h=selection(hub+"?game=lg-99");h.feed([a,b],a.key);check(h.A.key===a.key&&h.location.search.includes("lg-1"),"invalid URL")});
  await test("Temporary feed outage preserves unresolved deep link",()=>{const h=selection(hub+"?game=lg-2");h.feed([],null,"down");check(h.location.search.includes("lg-2"),"lost link");h.feed([a,b],a.key);check(h.A.key===b.key,"recovery ignored link")});
  await test("Empty schedule invalidates pending rink request and clears URL",()=>{const h=selection(hub+"?game=lg-2");h.feed([a,b],a.key);const t=h.A.token;h.feed([],null);check(h.A.token>t&&h.A.key===null&&!h.location.search.includes("game"),"stale session/URL")});
  await test("Changed same-game lineup remounts rink and clears stale spotlight",()=>{const h=selection(hub+"?game=lg-1");h.feed([a,b],a.key);const count=h.calls.mount;h.A.spotlight={side:"czech",position:"C",name:"A"};h.feed([{...a,czech:[{name:"Changed",position:"C"}]},b],a.key);check(h.calls.mount===count+1&&h.A.spotlight===null,"stale rink/spotlight")});
  await test("Unchanged lineup refresh does not remount rink",()=>{const h=selection(hub+"?game=lg-1");h.feed([a,b],a.key);const count=h.calls.mount;h.feed([JSON.parse(JSON.stringify(a)),b],a.key);check(h.calls.mount===count,"unnecessary remount")});
  await test("Early automatic player-card feed cannot override restored game",()=>{const h=selection(hub+"?game=lg-2");h.L.choice="unrelated";h.L.manual=false;h.feed([a,b],a.key);check(h.A.key===b.key&&h.L.choice===null,"automatic card override survived")});
  await test("Intentional card override survives automatic arena selection",()=>{const h=selection(hub);h.L.choice="unrelated";h.L.manual=true;h.feed([a,b],a.key);check(h.L.choice==="unrelated","manual choice lost");h.select(b.key,true);check(h.L.choice===null,"explicit rink selection failed to clear manual choice")});
  await test("Pinned game remains selected across empty temporary outage",()=>{const h=selection(hub+"?game=lg-2");h.feed([a,b],a.key);h.feed([],null,"down");check(h.A.key===b.key&&h.location.search.includes("lg-2"),"pinned game lost");h.feed([a,b],a.key);check(h.A.key===b.key,"wrong recovery game")});
  return results;
}

if (require.main === module) {
 const fs=require('node:fs'),path=require('node:path');
 run(fs.readFileSync(path.join(__dirname,'elite-live-hub-arena.js'),'utf8')).then(results=>{
  for(const r of results)console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.error?': '+r.error:''));
  if(results.some(r=>!r.pass))process.exitCode=1;
 }).catch(e=>{console.error(e);process.exitCode=1});
}

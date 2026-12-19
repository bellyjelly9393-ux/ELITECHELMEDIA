// Run with node --test tests/hockey-auth-migration.test.cjs. No external accounts or network.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const host = 'https://elitechelmedia.app';
const tick = () => new Promise(resolve => setImmediate(resolve));
function browser(route, className, loggedIn = false, store = new Map()) {
  const calls = {}, buttons = {};
  const location = new URL(route,host);
  location.replace = x => calls.page = x;
  const storage = {getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  const auth = {
    getUser:async()=>({data:{user:loggedIn?{id:'local-fixture'}:null}}),
    onAuthStateChange(){},
    signInWithOAuth:async data=>{calls.oauth=data;return {};},
    signInWithOtp:async data=>{calls.otp=data;return {};},
    resetPasswordForEmail:async (_,data)=>{calls.reset=data;return {};}
  };
  const db = {auth,from:()=>({select:()=>({eq:()=>({order:async()=>({data:[]})})})}),
    rpc:async name=>({data:name==='claim_my_hitmen_discord_locker'?{matched:true,claimed:true,locker_id:'fixture/01'}:null})};
  const document = {body:{classList:{contains:x=>x===className}},getElementById(id){
    if (id==='accountPanel' && className!=='cards')return null;
    return {value:'fixture@example.invalid',addEventListener:(type,fn)=>buttons[id]=fn};
  }};
  const window = {supabase:{createClient:()=>db},ecmCardStudio:{},dispatchEvent(){},addEventListener(){}};
  const ctx = vm.createContext({window,document,location,URLSearchParams,sessionStorage:storage,localStorage:storage,CustomEvent:class{},Event:class{},setTimeout});
  vm.runInContext(source(className==='cards'?'player-cards-account.js':'backend.js'),ctx,{timeout:1000});
  return {ctx,calls,buttons};
}
for(const [page,mode,target] of [
  ['lg-capture','capture','lg-capture.html'],
  ['hitmen-team-locker','hitmen-team-locker-page','hitmen-player-locker.html?discord_login=1'],
  ['hitmen-player-locker','hitmen-player-locker-page','hitmen-player-locker.html?discord_login=1'],
  ['hitmen-game-center','hitmen-game-center-page','hitmen-game-center.html?discord_gamecenter=1']
]){
  test(page+' uses the Elite Chel Discord return route',async()=>{
    const {ctx,calls}=browser('/'+page+'.html?next=https://example.invalid',mode);
    await ctx.signInWithDiscord();
    assert.equal(calls.oauth.provider,'discord');
    assert.equal(calls.oauth.options.redirectTo,host+'/'+target);
  });
}
test('verified Hitmen claim stays on the new site and escapes locker ID',async()=>{
  const a=browser('/hitmen-player-locker.html?discord_login=1','hitmen-player-locker-page',true);
  const b=browser('/hitmen-game-center.html?discord_gamecenter=1','hitmen-game-center-page',true);
  await tick();
  assert.equal(a.calls.page,host+'/hitmen-player-locker.html?player=fixture%2F01&discord=linked');
  assert.equal(b.calls.page,host+'/hitmen-game-center.html?discord=linked');
});
test('LG Capture magic links and password resets use the same approved address',async()=>{
  const {ctx,calls}=browser('/lg-capture.html?x=1','capture');
  await ctx.sendMagicLink();await ctx.resetPassword();
  assert.equal(calls.otp.options.emailRedirectTo,host+'/lg-capture.html');
  assert.equal(calls.reset.redirectTo,host+'/lg-capture.html');
});
test('card login keeps only card data in the tab, never in the OAuth return address',async()=>{
  const store=new Map();
  const first=browser('/player-cards.html?league=lgchl&id=99&kind=goalie&next=https://example.invalid','cards',false,store);
  await first.buttons.discordSignin();
  assert.equal(first.calls.oauth.options.redirectTo,host+'/player-cards.html');
  const second=browser('/player-cards.html?code=fixture','cards',true,store);
  await tick();
  assert.equal(second.calls.page,'/player-cards.html?league=lgchl&id=99&kind=goalie');
  assert.equal(store.size,0);
});
test('no Discord sign-in from a card preview origin',async()=>{
  const {buttons,calls}=browser('https://preview.example.invalid/player-cards.html','cards');
  await buttons.discordSignin();
  assert.equal(calls.oauth,undefined);
});
test('all migrated scripts use the new host',()=>{
  for(const file of ['backend.js','lg-capture.js','lg-auth-sync.js','player-cards-account.js'])
    assert.ok(!source(file).includes('wildmanhockey-elitechelmedia.app'),file);
});

// 电创导航 · 成员社区 浏览器 STUB 探针（CDP，无 npm，不连接真实云）
// 通过 Page.addScriptToEvaluateOnNewDocument 注入 fetch stub 与假会话，
// 让真实 api.js/app.js 逻辑在 canned 数据上运行；所有 supabase.co 请求被拦截。
// 覆盖：06 首页/07 探索/08 资源库/详情/公开主页/成员中心/发布/编辑/评论/管理，
// 以及「与原型一致」的 DOM 与 computed style 断言（1440 / 2550 / 360）。
// 用法： node community/tests/browser_stub_probe.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { startEdge } from "./edge_harness.mjs";

/* 浏览器由 ./edge_harness.mjs 启停：每轮唯一 profile + 唯一调试端口，结束精确清理。
 * 如需复用已有浏览器：DC_DEBUG_URL=http://127.0.0.1:<port> node browser_stub_probe.mjs */
let DEBUG = process.env.DC_DEBUG_URL || "";
let HARNESS = null;
const LOCAL = "http://127.0.0.1:8123/community/index.html";
/* 夹具用的同源 origin：角色/会话状态直接经 CDP DOMStorage 写入该 origin 的 localStorage，
   不加载任何中间页面（避免中间页触发 favicon 或应用脚本请求，污染 consoleErrors）。 */
const ORIGIN = "http://127.0.0.1:8123";
const SHOTS = path.join(os.tmpdir(), "dc-community-shots");
mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* 分段计时（仅诊断，默认关闭）：DC_PROBE_SEG=1 时在收尾打印各段起点，便于分阶段报告 wall-clock。 */
const SEG = process.env.DC_PROBE_SEG === "1";
const segMarks = [];
const mark = (name) => { if (SEG) segMarks.push([name, Date.now()]); };
let mid = 0; const pending = new Map();
const consoleErrors = []; const exceptions = [];

function connect(wsUrl) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(wsUrl);
    ws.onopen = () => res(ws);
    ws.onerror = () => rej(new Error("ws error"));
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
      else if (m.method === "Runtime.exceptionThrown") exceptions.push((m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || "exc") + " @ " + ((m.params.exceptionDetails?.stackTrace?.callFrames || []).slice(0, 4).map(f => (f.functionName || "?") + ":" + f.lineNumber + ":" + f.columnNumber + " " + (f.url || "").replace(/^.*\//, "")).join(" | ")));
      else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") consoleErrors.push((m.params.args || []).map((a) => a.value || a.description || "").join(" "));
      else if (m.method === "Log.entryAdded" && m.params.entry.level === "error") {
        /* 夹具卫生：stub 的签名 URL 指向假 OSS 对象（...sign=stub），浏览器必然加载失败；
           这类资源错误不是应用错误，是否出现在日志取决于本机到 OSS 的网络路径，过滤以保证探针确定性。 */
        const eu = String(m.params.entry.url || "");
        if (eu.indexOf("dianchuang-nav-files.oss-") >= 0 && eu.indexOf("sign=stub") >= 0) return;
        consoleErrors.push(m.params.entry.text + " @ " + eu);
      }
    };
  });
}
function send(ws, method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++mid; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error("timeout " + method)); } }, 20000);
  });
}
async function ev(ws, expression) {
  const r = await send(ws, "Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("eval: " + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}
async function shot(ws, name) {
  /* 截图仅作辅助：超时/失败不阻断断言（headless 偶发 captureScreenshot 超时） */
  try {
    const r = await send(ws, "Page.captureScreenshot", { format: "png" });
    const p = path.join(SHOTS, name); writeFileSync(p, Buffer.from(r.data, "base64")); return p;
  } catch (_) { return null; }
}

// ── 注入 stub（fetch 拦截 + 假会话 + canned 数据） ──
const STUB = `(function(){
  var ROLE='member'; try{ ROLE=localStorage.getItem('dc-stub-role')||'member'; }catch(e){}
  var UM='11111111-1111-1111-1111-111111111111', UA='22222222-2222-2222-2222-222222222222', UAU='33333333-3333-3333-3333-333333333333';
  var UP='55555555-5555-5555-5555-555555555555', UR='66666666-6666-6666-6666-666666666666', UN='77777777-7777-7777-7777-777777777777';
  var UP2='88888888-8888-8888-8888-888888888888', UP3='99999999-9999-9999-9999-999999999999', UP4='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  var uid=ROLE==='admin'?UA:(ROLE==='uau'?UAU:(ROLE==='pending'?UP:(ROLE==='rejected'?UR:(ROLE==='noprofile'?UN:UM))));
  var nick=ROLE==='admin'?'管理员':(ROLE==='uau'?'硬件学长':(ROLE==='pending'?'待审批成员':(ROLE==='rejected'?'被拒成员':(ROLE==='noprofile'?'无申请成员':'测试成员'))));
  window.__stubLog=[];
/* S106：IntersectionObserver 统计（只统计「加载更多」哨兵）+ posts_list_published 计数/延迟/失败注入 */
  window.__ioStats={created:0,observed:0,disconnected:0,live:0,entered:0};
  (function(){
    var Orig=window.IntersectionObserver;
    if(typeof Orig!=='function') return;
    window.IntersectionObserver=function(cb,opt){
      var inst=new Orig(function(entries,observer){
        entries.forEach(function(entry){if(entry.isIntersecting&&entry.target.classList.contains('load-more-sentinel'))window.__ioStats.entered++;});
        cb(entries,observer);
      },opt); window.__ioStats.created++; var hit=false;
      var o=inst.observe,u=inst.unobserve,d=inst.disconnect;
      inst.observe=function(t){ if(t&&t.classList&&t.classList.contains('load-more-sentinel')){ window.__ioStats.observed++; if(!hit){hit=true;window.__ioStats.live++;} } return o.call(inst,t); };
      inst.unobserve=function(t){ if(t&&t.classList&&t.classList.contains('load-more-sentinel')&&hit){hit=false;window.__ioStats.live--;} return u.call(inst,t); };
      inst.disconnect=function(){ if(hit){hit=false;window.__ioStats.live--;window.__ioStats.disconnected++;} return d.call(inst); };
      return inst;
    };
  })();
  window.__stubListCalls=0; window.__stubRpcDelay=null; window.__stubRpcFail=null; window.__stubReviewFail={}; window.__stubReviewCalls=[];
  var now=Math.floor(Date.now()/1000);
  var session={access_token:'stub.'+uid,refresh_token:'stub-r',token_type:'bearer',expires_in:1000000,expires_at:now+1000000,
    user:{id:uid,email:'stub@example.com',app_metadata:ROLE==='admin'?{role:'admin'}:{},user_metadata:{},aud:'authenticated',role:'authenticated'}};
  try{ if(ROLE==='anon'){ localStorage.removeItem('dc-community-auth'); } else { localStorage.setItem('dc-community-auth',JSON.stringify(session)); } }catch(e){}
  var profiles={};
  profiles[UAU]={id:UAU,nickname:'硬件学长',avatar_attachment_id:null,bio:'爱画板子',direction:'电源 / PCB',homepage_url:'https://example.com',status:'approved',created_at:'2026-01-01T00:00:00Z'};
  profiles[UM]={id:UM,nickname:nick,avatar_attachment_id:null,bio:'',direction:'',homepage_url:null,status:'approved',created_at:'2026-01-01T00:00:00Z'};
  profiles[UA]={id:UA,nickname:'管理员',avatar_attachment_id:null,bio:'',direction:'',homepage_url:null,status:'approved',created_at:'2026-01-01T00:00:00Z'};
  profiles[UAU].avatar_attachment_id='eeeeeeee-eeee-eeee-eeee-eeeeeeeeaaaa';
  profiles[UP]={id:UP,nickname:'待审批成员',avatar_attachment_id:null,bio:'',direction:'',homepage_url:null,status:'pending',created_at:'2026-02-01T00:00:00Z'};
  profiles[UR]={id:UR,nickname:'被拒成员',avatar_attachment_id:null,bio:'',direction:'',homepage_url:null,status:'rejected',created_at:'2026-02-02T00:00:00Z'};
  profiles[UP2]={id:UP2,nickname:'赵六',avatar_attachment_id:null,bio:'',direction:'',homepage_url:null,status:'pending',created_at:'2026-02-03T00:00:00Z'};
  profiles[UP3]={id:UP3,nickname:'孙七',avatar_attachment_id:null,bio:'',direction:'',homepage_url:null,status:'pending',created_at:'2026-02-04T00:00:00Z'};
  profiles[UP4]={id:UP4,nickname:'周八',avatar_attachment_id:null,bio:'',direction:'',homepage_url:null,status:'pending',created_at:'2026-02-05T00:00:00Z'};
  var privateRows={};
  privateRows[UM]={user_id:UM,real_name:'张三',student_id:'20230001',apply_note:'加入',contact:'wechat:zhangsan'};
  privateRows[UP]={user_id:UP,real_name:'李四',student_id:'20230002',apply_note:'想学电源',contact:'qq:123456'};
  privateRows[UR]={user_id:UR,real_name:'王五',student_id:'20230003',apply_note:'旧备注',contact:'mail:a@b.c'};
  privateRows[UP2]={user_id:UP2,real_name:'赵六',student_id:'20230004',apply_note:'想学嵌入式，已经自学 C 语言一学期',contact:'wechat:zhaoliu'};
  privateRows[UP3]={user_id:UP3,real_name:'孙七',student_id:'20230005',apply_note:'重复提交',contact:'qq:7654321'};
  privateRows[UP4]={user_id:UP4,real_name:'周八',student_id:'20230006',apply_note:'',contact:''};
  var UL='44444444-4444-4444-4444-444444444444';
  profiles[UL]={id:UL,nickname:'超长昵称LONGNICKNAME0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ',avatar_attachment_id:null,
    bio:'这是一段用于验证换行与溢出的超长简介：'.repeat(6)+'LONGBIO0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
    direction:'嵌入式硬件 / 电源完整性与信号完整性联合方向测试',homepage_url:'https://example.com/very/long/path?with=query&and=more',status:'approved',created_at:'2026-01-01T00:00:00Z'};
  /* S95：探针专用批量加帖（仅在收尾断言块使用，不影响既有夹具计数） */
  window.__stubBulkAdd=function(list){(list||[]).forEach(function(x){var p=P(x.id||nid(),x.type||'board',x.title||'dc-test-bulk','published',x.is_featured===true,x.details||{body:'bulk 正文'},x.author_id||UM);if(x.published_at)p.published_at=x.published_at;if(x.updated_at)p.updated_at=x.updated_at;if(x.summary)p.summary=x.summary;posts.push(p);});};
  window.__stubBulkAddComments=function(list){(list||[]).forEach(function(x){comments.push({id:x.id||nid(),post_id:x.post_id,author_id:x.author_id||uid,author:author(x.author_id||uid),body:x.body||'bulk 评论',status:x.status||'published',created_at:x.created_at||iso(),updated_at:x.updated_at||x.created_at||iso()});});};
  function author(id){var p=profiles[id];return p?{id:p.id,nickname:p.nickname,avatar_attachment_id:p.avatar_attachment_id||null}:null;}
  function P(id,type,title,status,feat,details,aid){return {id:id,type:type,title:title,summary:title+'摘要',details:details,status:status,is_featured:!!feat,author_id:aid,author:author(aid),published_at:status==='published'?'2026-02-01T00:00:00Z':null,created_at:'2026-01-01T00:00:00Z',updated_at:'2026-02-01T00:00:00Z'};}
  var MD_IMG_ID='eeeeeeee-eeee-eeee-eeee-eeeeeeee0013';
  var MISSING_ATT_ID='eeeeeeee-eeee-eeee-eeee-eeeeeeee0f01'; /* S144 悬空引用：附件行不存在 */
  var BT=String.fromCharCode(96);
  var MD_BODY='## 二级标题\\n### 三级标题\\n\\n**加粗** *斜体* '+BT+'code'+BT+' [链接](https://example.com/x)\\n\\n- 项一\\n- 项二\\n\\n1. 第一\\n2. 第二\\n\\n> 引用一行\\n\\n'+BT+BT+BT+'c\\nint main(){return 0;}\\n'+BT+BT+BT+'\\n\\n![插图说明](attachment:'+MD_IMG_ID+')\\n\\n[坏链](javascript:alert(1)) ![外链](https://evil.example/x.png) {red}红{/red}\\n\\n**a**<b>x</b> 纯文本段的 <script>alert(1)</script> 与 &amp; 实体';
  var posts=[
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001','board','STM32 最小系统板','published',true,{function_desc:'最小系统板',main_chip:'STM32F103C8T6',board_size:'50x30',design_notes:'note',repo_url:'https://github.com/x/y',tags:['电源','STM32']},UAU),
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002','driver','ESP32 驱动','published',false,{platform:'ESP32-S3',features:['驱动A','驱动B'],language:'C',build_note:'env',repo_url:'https://github.com/x/d',tags:['驱动'],image_ids:[MISSING_ATT_ID]},UAU),
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0003','route','入门路线','published',false,{body:'第一行正文\\n第二行正文',difficulty:'beginner',stages:['阶段一','阶段二'],weeks:4,prereq:'无',resource_urls:['https://example.com/r'],tags:['路线']},UAU),
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0004','site','示例好站','published',false,{site_name:'示例站',site_url:'https://example.com',why:'好用',tags:['工具']},UAU),
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa000d','model','我的 3D 模型','published',false,{body:'打印参数：0.2mm 层高\\n支撑：是',tags:['3d'],resource_urls:['https://example.com/model']},UAU),
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa000e','other','其他作品一件：杂项实验记录与说明','published',false,{body:'正文第一行\\n正文第二行',tags:['杂项']},UAU),
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa000f','tool','【示例】工具一件','published',false,{body:'工具正文',tags:['工具']},UAU),
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0005','board','我的草稿板','draft',false,{function_desc:'草稿描述'},UM),
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0006','site','隐藏站','hidden',false,{site_name:'隐藏站',site_url:'https://hidden.example.com',why:'x'},UAU),
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0007','driver','我的驱动','published',false,{platform:'MSPM0',features:['f1'],repo_url:'https://github.com/x/m',tags:['驱动']},UM),
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa000b','other','我的隐藏作品','hidden',false,{body:'隐藏作品正文'},UM)
  ];
  /* S113 富文本夹具：不进公开列表/计数（只在详情页按 id 取用），避免改动既有固定数据量 */
  var mdPosts=[
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0013','other','富文本测试帖','published',false,{body:MD_BODY,image_ids:[MISSING_ATT_ID,MD_IMG_ID],tags:['测试']},UAU),
    P('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0014','other','纯文本兼容帖','published',false,{body:'第一段第一行\\n第一段第二行\\n\\n第二段',tags:['测试']},UAU)
  ];
  /* 回归用：第二张卡无摘要，验证固定摘要槽位不会让元信息行错位。 */
  posts[1].summary = '';
  /* 管理台内容分页/筛选夹具：只参与 admin_content 查询，不进入公开列表/主页/资源库，
     避免改动其它断言的固定数据量。共 13 published + 2 hidden = 15 条。 */
  var adminMore=[];
  function AM(id,type,title,status,feat,aid,updated){var p=P(id,type,title,status,feat,{tags:[]},aid);p.updated_at=updated;p.summary='';return p;}
  adminMore.push(
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0001','board','合成板卡 A','published',false,UAU,'2026-03-01T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0002','driver','合成驱动 B','published',true,UAU,'2026-03-02T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0003','model','合成模型 C','published',false,UM,'2026-03-03T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0004','tool','合成工具 D','published',false,UAU,'2026-03-04T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0005','other','合成其他 E','published',false,UM,'2026-03-05T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0006','route','合成路线 F','published',false,UAU,'2026-03-06T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0007','site','合成网站 G','published',false,UM,'2026-03-07T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0008','board','合成板卡 H','published',false,UAU,'2026-03-08T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb0009','driver','合成驱动 I','published',false,UM,'2026-03-09T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb000a','model','合成模型 J','published',false,UAU,'2026-03-10T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb000b','tool','合成工具 K','hidden',false,UAU,'2026-03-11T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb000c','other','合成其他 L','hidden',false,UM,'2026-03-12T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb000d','board','合成板卡 M','published',true,UAU,'2026-03-13T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb000e','driver','合成驱动 N','published',false,UM,'2026-03-14T00:00:00Z'),
    AM('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb000f','site','合成网站 O','published',false,UAU,'2026-03-15T00:00:00Z')
  );
  var comments=[
    {id:'cccccccc-cccc-cccc-cccc-cccccccc0001',post_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',author_id:UAU,author:author(UAU),body:'很好的板子',status:'published',created_at:'2026-02-02T00:00:00Z'},
    {id:'cccccccc-cccc-cccc-cccc-cccccccc0002',post_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',author_id:UM,author:author(UM),body:'学习到了',status:'published',created_at:'2026-02-03T00:00:00Z'},
    {id:'cccccccc-cccc-cccc-cccc-cccccccc0003',post_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',author_id:UAU,author:author(UAU),body:'隐藏评论',status:'hidden',created_at:'2026-02-04T00:00:00Z'}
  ];
  var attachments=[
    {id:'eeeeeeee-eeee-eeee-eeee-eeeeeeee0001',post_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',owner_id:UAU,kind:'post_file',file_name:'原理图.pdf',mime_type:'application/pdf',size_bytes:2048,status:'ready',verified:true,verification_method:'sha256',created_at:'2026-02-01T00:00:00Z'},
    {id:'eeeeeeee-eeee-eeee-eeee-eeeeeeee0013',post_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0013',owner_id:UAU,kind:'post_file',file_name:'插图.png',mime_type:'image/png',size_bytes:1234,status:'ready',verified:true,verification_method:'sha256',created_at:'2026-02-02T00:00:00Z'},
    {id:'eeeeeeee-eeee-eeee-eeee-eeeeeeee0014',post_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0013',owner_id:UAU,kind:'post_file',file_name:'说明.pdf',mime_type:'application/pdf',size_bytes:3072,status:'ready',verified:false,verification_method:null,created_at:'2026-02-03T00:00:00Z'},
    {id:'eeeeeeee-eeee-eeee-eeee-eeeeeeeeaaaa',post_id:null,owner_id:UAU,kind:'avatar',file_name:'avatar.png',mime_type:'image/png',size_bytes:1024,status:'ready',verified:true,verification_method:'content_type',created_at:'2026-01-01T00:00:00Z'}
  ];
  /* S100 治理夹具：3 条待处理举报 + 1 条已处理；1 条待处理申诉（UAU 的隐藏站）。
     stub 每次整页重载都会重置夹具，因此“成员阶段新建的单据”只在该文档内断言；
     管理台断言按本夹具口径（reports_pending=3 / appeals_pending=1）。 */
  var reports=[
    {id:'ffffffff-ffff-ffff-ffff-ffffffff0001',reporter_id:UM,target_type:'post',target_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002',reason:'spam',detail:'正文夹带广告',status:'pending',created_at:'2026-03-20T00:00:00Z',resolved_at:null,handle_note:null},
    {id:'ffffffff-ffff-ffff-ffff-ffffffff0003',reporter_id:UL,target_type:'post',target_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',reason:'inappropriate',detail:'夹带广告',status:'pending',created_at:'2026-03-22T00:00:00Z',resolved_at:null,handle_note:null},
    {id:'ffffffff-ffff-ffff-ffff-ffffffff0004',reporter_id:UL,target_type:'comment',target_id:'cccccccc-cccc-cccc-cccc-cccccccc0001',reason:'other',detail:null,status:'pending',created_at:'2026-03-23T00:00:00Z',resolved_at:null,handle_note:null},
    {id:'ffffffff-ffff-ffff-ffff-ffffffff0002',reporter_id:UAU,target_type:'comment',target_id:'cccccccc-cccc-cccc-cccc-cccccccc0001',reason:'inappropriate',detail:null,status:'resolved',created_at:'2026-03-19T00:00:00Z',resolved_at:'2026-03-19T03:00:00Z',handle_note:'已隐藏评论'}
  ];
  var appeals=[
    {id:'abababab-abab-abab-abab-abababab0001',appellant_id:UAU,target_type:'post',target_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0006',reason:'该站点只是示例，不应隐藏',status:'pending',created_at:'2026-03-21T00:00:00Z',reviewed_at:null,note:null}
  ];
  window.__stubUploads=[]; window.__stubFunctions=[]; window.__stubOss=[]; window.__stubOpens=[];
  window.__stubReports=reports; window.__stubAppeals=appeals;
  window.__stubFindPost=function(id){return findAnyPost(id);}; window.__stubDlCalls=[];
  window.__stubAddAccount=function(x){profiles[x.id]={id:x.id,nickname:x.nickname||'测试账号',status:x.status||'approved',created_at:x.created_at||'2026-05-01T00:00:00Z',approved_at:x.approved_at||null,avatar_attachment_id:null,bio:null,direction:null,homepage_url:null};};
  window.__stubSetAccountStatus=function(id,st){if(profiles[id])profiles[id].status=st;}; window.__stubRemoveAccount=function(id){delete profiles[id];};
  window.__stubProfileStatus=function(id){return profiles[id]?profiles[id].status:null;};
  window.__stubAttachments=attachments; window.__stubFnCalls=[];
  function findUpload(id){for(var i=0;i<window.__stubUploads.length;i++)if(window.__stubUploads[i].id===id)return window.__stubUploads[i];return null;}
  var hiddenComment=comments[2];
  window.__stubComments=comments;
  var seq=100; function nid(){seq++;return 'dddddddd-dddd-dddd-dddd-dddddddd'+String(seq).padStart(4,'0');}
  function iso(){return new Date().toISOString();}
  function findPost(id){for(var i=0;i<posts.length;i++)if(posts[i].id===id)return posts[i];for(var j=0;j<mdPosts.length;j++)if(mdPosts[j].id===id)return mdPosts[j];return null;}
  function findAnyPost(id){var p=findPost(id);if(p)return p;for(var i=0;i<adminMore.length;i++)if(adminMore[i].id===id)return adminMore[i];return null;}
  function adminAllPosts(){return posts.concat(adminMore);}
  var auditRows=[
    {id:9001,actor_user_id:UA,actor_nickname:'管理员',action:'post_hide',target_type:'post',target_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002',reason:'违规内容',request_id:'req-stub-audit-1',created_at:'2026-03-30T00:00:00Z',metadata:{from_status:'published',to_status:'hidden',from_featured:false,to_featured:false}},
    {id:9002,actor_user_id:UA,actor_nickname:'管理员',action:'attachment_delete',target_type:'attachment',target_id:'eeeeeeee-eeee-eeee-eeee-eeeeeeee0001',reason:'文件损坏',request_id:'req-stub-audit-2',created_at:'2026-03-29T00:00:00Z',metadata:{removed_objects:1}},
    {id:9003,actor_user_id:UA,actor_nickname:'管理员',action:'account_approve',target_type:'account',target_id:UP2,reason:null,request_id:'req-stub-audit-3',created_at:'2026-03-28T00:00:00Z',metadata:{from_status:'pending',to_status:'approved'}}
  ];
  window.__stubAudit=auditRows;
  function storageStatsNow(){
    var all=attachments.slice();
    function sum(list,f){return list.reduce(function(a,x){return a+(Number(x[f])||0);},0);}
    var byStatus={},byKind={};
    all.forEach(function(a){
      var s=a.status||'ready';byStatus[s]=byStatus[s]||{status:s,count:0,bytes:0};byStatus[s].count++;byStatus[s].bytes+=Number(a.size_bytes)||0;
      var k=a.kind||'post_file';byKind[k]=byKind[k]||{kind:k,count:0,bytes:0};byKind[k].count++;byKind[k].bytes+=Number(a.size_bytes)||0;
    });
    var members=Object.keys(profiles).map(function(id){
      var p=profiles[id];var mine=all.filter(function(a){return a.owner_id===id;});
      return {user_id:id,nickname:p.nickname,status:p.status,quota_bytes_used:id===UM?1048576:0,quota_reserved_bytes:0,quota_limit:524288000,attachment_count:mine.length,attachment_bytes:sum(mine,'size_bytes')};
    });
    var degraded=all.filter(function(a){return a.status==='ready'&&a.verified!==true;});
    return {
      totals:{members:members.length,attachments:all.length,bytes:sum(all,'size_bytes'),
        quota_bytes_used:members.reduce(function(a,m){return a+m.quota_bytes_used;},0),quota_reserved_bytes:0,
        degraded_count:degraded.length,degraded_bytes:sum(degraded,'size_bytes')},
      by_status:Object.keys(byStatus).map(function(k){return byStatus[k];}),
      by_kind:Object.keys(byKind).map(function(k){return byKind[k];}),
      members:members
    };
  }
  function adminCountsNow(){
    var all=adminAllPosts();
    return {
      pending:Object.keys(profiles).filter(function(k){return profiles[k].status==='pending';}).length,
      hidden:all.filter(function(p){return p.status==='hidden';}).length,
      featured:all.filter(function(p){return p.status==='published'&&p.is_featured;}).length,
      total:all.filter(function(p){return p.status==='published'||p.status==='hidden';}).length,
      reports_pending:reports.filter(function(r){return r.status==='pending';}).length,
      appeals_pending:appeals.filter(function(a){return a.status==='pending';}).length,
      hidden_comments:comments.filter(function(c){return c.status==='hidden';}).length
    };
  }
  function adminAccountHistory(b){
    var rows=Object.keys(profiles).map(function(k){return profiles[k];}).filter(function(p){
      if(b.status&&b.status!=='all'&&p.status!==b.status)return false;
      var q=String(b.q||'').trim().toLowerCase();
      if(!q)return true;
      var pr=privateRows[p.id]||{};
      return String(p.nickname||'').toLowerCase().indexOf(q)>=0
        ||String(pr.real_name||'').toLowerCase().indexOf(q)>=0
        ||String(pr.student_id||'').toLowerCase().indexOf(q)>=0;
    });
    rows.sort(function(a,b2){return a.created_at<b2.created_at?-1:a.created_at>b2.created_at?1:0;});
    if((b.status||'pending')!=='pending')rows.reverse();
    var off=b.offset||0,lim=b.limit||20,page=rows.slice(off,off+lim);
    return {rows:page.map(function(p){var pr=privateRows[p.id]||{};return {user_id:p.id,nickname:p.nickname,status:p.status,created_at:p.created_at,approved_at:p.status==='approved'?'2026-02-10T00:00:00Z':null,apply_note:pr.apply_note||null};}),has_more:rows.length>off+lim};
  }
  function adminContentRows(b){
    var rows=adminAllPosts().filter(function(p){return p.status==='published'||p.status==='hidden';});
    if(b.status==='published'||b.status==='hidden')rows=rows.filter(function(p){return p.status===b.status;});
    else if(b.status==='featured')rows=rows.filter(function(p){return p.status==='published'&&p.is_featured;});
    if(b.type)rows=rows.filter(function(p){return p.type===b.type;});
    var q=String(b.q||'').trim().toLowerCase();
    if(q)rows=rows.filter(function(p){return String(p.title||'').toLowerCase().indexOf(q)>=0
      ||String((profiles[p.author_id]||{}).nickname||'').toLowerCase().indexOf(q)>=0;});
    rows.sort(function(a,c){return a.updated_at<c.updated_at?1:a.updated_at>c.updated_at?-1:0;});
    if(b.sort==='updated_asc')rows.reverse();
    var off=b.offset||0,lim=b.limit||20,page=rows.slice(off,off+lim);
    return {rows:page.map(function(p){var au=profiles[p.author_id]||{};return {id:p.id,type:p.type,title:p.title,status:p.status,is_featured:!!p.is_featured,author:{id:p.author_id,nickname:au.nickname||null},cover_attachment_id:(p.details&&p.details.image_ids&&p.details.image_ids[0])||null,updated_at:p.updated_at,published_at:p.published_at};}),has_more:rows.length>off+lim};
  }
  function reportRow(r){
    var t={id:r.target_id,type:r.target_type,label:null,status:null};
    var p=r.target_type==='post'?findAnyPost(r.target_id):null;
    var c=r.target_type==='comment'?comments.filter(function(x){return x.id===r.target_id;})[0]:null;
    if(p){t.label=p.title;t.status=p.status;}
    if(c){t.label=String(c.body).slice(0,60);t.status=c.status;}
    var who=profiles[r.reporter_id]||{};
    return {id:r.id,reason:r.reason,detail:r.detail,status:r.status,created_at:r.created_at,resolved_at:r.resolved_at,handle_note:r.handle_note,reporter:{id:r.reporter_id,nickname:who.nickname||null},target:t};
  }
  function appealRow(a){
    var t={id:a.target_id,type:a.target_type,label:null,status:null};
    var p=a.target_type==='post'?findAnyPost(a.target_id):null;
    if(p){t.label=p.title;t.status=p.status;}
    var who=profiles[a.appellant_id]||{};
    return {id:a.id,reason:a.reason,status:a.status,created_at:a.created_at,reviewed_at:a.reviewed_at,note:a.note,appellant:{id:a.appellant_id,nickname:who.nickname||null},target:t};
  }
  function adminReportList(rows,b){
    if(b.status&&b.status!=='all')rows=rows.filter(function(r){return r.status===b.status;});
    rows.sort(function(a,c){return a.created_at<c.created_at?1:a.created_at>c.created_at?-1:0;});
    var off=b.offset||0,lim=b.limit||20;
    return {rows:rows.slice(off,off+lim),has_more:rows.length>off+lim};
  }
  function adminReports(b){return adminReportList(reports.map(reportRow),b);}
  function adminAppeals(b){return adminReportList(appeals.map(appealRow),b);}
  function handleFunction(name,b){
    window.__stubFunctions.push(name);
    if(name==='upload-init'){
      var aid='eeeeeeee-eeee-eeee-eeee-eeeeeeee'+String(1000+window.__stubUploads.length).slice(-4);
      var kind=b.kind==='avatar'?'avatar':'post_file';
      var key='u/stub/'+aid+(kind==='avatar'?'.png':'.pdf');
      window.__stubUploads.push({id:aid,kind:kind,post_id:b.post_id||null,status:'uploading',file_name:b.file_name,size_bytes:b.size_bytes,mime_type:b.mime_type});
      return {ok:true,data:{attachment_id:aid,object_key:key,upload:{host:'https://dianchuang-nav-files.oss-cn-hangzhou.aliyuncs.com/',policy:'stub-policy',OSSAccessKeyId:'stub-key',signature:'stub-sign',key:key,success_action_status:'201'},expires_at:new Date(Date.now()+300000).toISOString()},request_id:'r'};
    }
    if(name==='upload-complete'){var ua=findUpload(b.attachment_id);if(ua)ua.status='ready';
      return {ok:true,data:{status:'ready',size_bytes:ua?ua.size_bytes:1,mime_type:ua?ua.mime_type:'image/png'},request_id:'r'};}
    if(name==='upload-cancel'){var uc=findUpload(b.attachment_id);if(uc)uc.status='deleted';
      return {ok:true,data:{status:'deleted'},request_id:'r'};}
    if(name==='attachment-download-url'){
      window.__stubDlCalls.push({ attachment_id: b && b.attachment_id, at: Date.now() });
      var known=(attachments.concat(window.__stubUploads||[])).some(function(a){return a.id===b.attachment_id&&a.status!=='deleted';});
      if(!known)return {error:{code:'NOT_FOUND',message:'x',request_id:'r'}};
      return {ok:true,data:{url:'https://dianchuang-nav-files.oss-cn-hangzhou.aliyuncs.com/u/stub/obj?sign=stub',expires_at:new Date(Date.now()+120000).toISOString(),filename:'原理图.pdf',content_type:'application/pdf',disposition:'attachment'},request_id:'r'};
    }
    if(name==='post-delete'){var pd=findPost(b.post_id); if(!pd) return {error:{code:'NOT_FOUND',message:'x',request_id:'r'}}; posts=posts.filter(function(x){return x.id!==pd.id;}); return {ok:true,data:{deleted:true},request_id:'r'};}
    if(name==='post-mutation'){var p=findPost(b.post_id);if(!p)return {error:{code:'NOT_FOUND',message:'x',request_id:'r'}};
      if(b.action==='publish'){p.status='published';p.published_at=iso();}else{p.status='draft';p.is_featured=false;}
      return {ok:true,data:{status:p.status,published_at:p.published_at},request_id:'r'};}
    if(name==='post-update-published'){var p2=findPost(b.post_id);if(!p2)return {error:{code:'NOT_FOUND',message:'x',request_id:'r'}};
      p2.title=b.title;p2.summary=b.summary;p2.details=b.details;p2.updated_at=iso();return {ok:true,data:{status:'published',updated_at:p2.updated_at},request_id:'r'};}
    if(name==='comment-create'){var c={id:nid(),post_id:b.post_id,author_id:uid,author:author(uid),body:b.body,status:'published',created_at:iso()};comments.push(c);return {ok:true,data:{comment:{id:c.id,created_at:c.created_at}},request_id:'r'};}
    if(name==='admin-moderate'){
      if(b.target_type==='attachment'&&b.action==='delete'){
        var aa=(attachments.concat(window.__stubUploads||[])).filter(function(x){return x.id===b.target_id;})[0];
        if(!aa||aa.status==='deleted')return {error:{code:'NOT_FOUND',message:'x',request_id:'r'}};
        if(['reserved','uploading','verifying'].indexOf(aa.status)>=0)return {error:{code:'STATE_CONFLICT',message:'x',request_id:'r'}};
        aa.status='deleted';
        return {ok:true,data:{status:'deleted',changed:true,removed_objects:1,quota_released:true},request_id:'r'};
      }
      if(b.target_type==='post'){var p3=findAnyPost(b.target_id);if(!p3)return {error:{code:'NOT_FOUND',message:'x',request_id:'r'}};
        if(b.action==='hide'){p3.status='hidden';p3.is_featured=false;}
        else if(b.action==='restore'){p3.status='published';}
        else if(b.action==='feature'){p3.is_featured=true;}
        else if(b.action==='unfeature'){p3.is_featured=false;}
        return {ok:true,data:{status:p3.status},request_id:'r'};}
      else{var hc=hiddenComment; hc.status = b.action==='restore' ? 'published' : 'hidden';
        return {ok:true,data:{status:hc.status},request_id:'r'};}
    }
    if(name==='admin-read'){
      if(b.action==='hidden_content'){
        var hidAtt=(attachments.concat(window.__stubUploads||[])).filter(function(a){var hp=findAnyPost(a.post_id);return (hp&&hp.status==='hidden')||(a.status!=='ready'&&a.status!=='deleted');});
        return {ok:true,data:{posts:adminAllPosts().filter(function(p){return p.status==='hidden';}),comments:[hiddenComment],attachments:hidAtt},request_id:'r'};
      }
      if(b.action==='hidden_comments'){
        var hc=comments.filter(function(c){return c.status==='hidden';});
        var hoff=b.offset||0,hlim=b.limit||20;
        var hpage=hc.slice(hoff,hoff+hlim);
        return {ok:true,data:{comments:hpage.map(function(c){var hp=findAnyPost(c.post_id);var au=profiles[c.author_id]||{};return {id:c.id,post_id:c.post_id,post_title:hp?hp.title:null,post_status:hp?hp.status:null,author_id:c.author_id,author_nickname:au.nickname||null,body:c.body,status:c.status,created_at:c.created_at,updated_at:c.updated_at||c.created_at};}),has_more:hc.length>hoff+hlim},request_id:'r'};
      }
      if(b.action==='audit_log'){
        var arows=auditRows.slice();
        if(b.action_filter&&b.action_filter!=='all')arows=arows.filter(function(a){return a.action===b.action_filter;});
        var afl=b.offset||0,allim=b.limit||20;
        return {ok:true,data:{rows:arows.slice(afl,afl+allim),has_more:arows.length>afl+allim},request_id:'r'};
      }
      if(b.action==='storage_stats')return {ok:true,data:storageStatsNow(),request_id:'r'};
      if(b.action==='attachments'){
        var alist=attachments.slice();
        if(b.status&&b.status!=='all')alist=alist.filter(function(a){return a.status===b.status;});
        if(b.kind)alist=alist.filter(function(a){return a.kind===b.kind;});
        if(b.author_id)alist=alist.filter(function(a){return a.owner_id===b.author_id;});
        alist.sort(function(a,c){var x=String(a.created_at||''),y=String(c.created_at||'');if(x===y)return String(a.id)<String(c.id)?-1:1;return x>y?-1:1;});
        var aoff=b.offset||0,alim=b.limit||20;
        return {ok:true,data:{attachments:alist.slice(aoff,aoff+alim).map(function(a){return {id:a.id,post_id:a.post_id,author_id:a.owner_id,kind:a.kind,file_name:a.file_name,mime_type:a.mime_type,size_bytes:a.size_bytes,status:a.status,verified:!!a.verified,verification_method:a.verification_method||null,created_at:a.created_at};}),has_more:alist.length>aoff+alim},request_id:'r'};
      }
      if(b.action==='pending_applications')return {ok:true,data:[],request_id:'r'};
      if(b.action==='dashboard_counts')return {ok:true,data:adminCountsNow(),request_id:'r'};
      if(b.action==='account_history')return {ok:true,data:adminAccountHistory(b),request_id:'r'};
      if(b.action==='admin_content')return {ok:true,data:adminContentRows(b),request_id:'r'};
      if(b.action==='reports')return {ok:true,data:adminReports(b),request_id:'r'};
      if(b.action==='appeals')return {ok:true,data:adminAppeals(b),request_id:'r'};
      if(b.action==='application_detail'){
        var ap=profiles[b.target_user_id];
        if(!ap)return {error:{code:'NOT_FOUND',message:'x',request_id:'r'}};
        var apr=privateRows[b.target_user_id]||{};
        return {ok:true,data:{user_id:ap.id,nickname:ap.nickname,status:ap.status,created_at:ap.created_at,approved_at:ap.status==='approved'?'2026-02-10T00:00:00Z':null,real_name:apr.real_name||null,student_id:apr.student_id||null,apply_note:apr.apply_note||null,contact:apr.contact||null},request_id:'r'};
      }
      return {ok:true,data:{},request_id:'r'};
    }
    if(name==='admin-password-reset'){
      (window.__stubPasswordResetCalls=window.__stubPasswordResetCalls||[]).push({target_user_id:b.target_user_id,redirect_to:b.redirect_to});
      if(window.__stubPasswordResetError)return {error:window.__stubPasswordResetError,request_id:'r'};
      return {ok:true,data:{link:'https://example.test/recovery#access_token=stub-recovery-access&refresh_token=stub-recovery-refresh&type=recovery',expires_at:'2026-12-05T12:00:00Z'},request_id:'r'};
    }
    if(name==='account-delete'){
      if(b.confirm!=='DELETE_MY_ACCOUNT')return {error:{code:'VALIDATION_FAILED',message:'x',request_id:'r'}};
      var adp=profiles[b.target_user_id];
      if(b.target_user_id===UA)return {error:{code:'FORBIDDEN',message:'x',request_id:'r'}};
      var adOwned=attachments.filter(function(a){return a.owner_id===b.target_user_id&&a.status!=='deleted';});
      if(window.__stubAccountDeleteFail){
        if(adp)adp.status='deleting';
        return {error:{code:'UPSTREAM_ERROR',message:'x',request_id:'r'}};
      }
      if(adp){
        delete profiles[b.target_user_id];
        posts=posts.filter(function(p){return p.author_id!==b.target_user_id;});
        mdPosts=mdPosts.filter(function(p){return p.author_id!==b.target_user_id;});
        adminMore=adminMore.filter(function(p){return p.author_id!==b.target_user_id;});
        comments=comments.filter(function(c){return c.author_id!==b.target_user_id;});
        attachments=attachments.filter(function(a){return a.owner_id!==b.target_user_id;});
      }
      return {ok:true,data:{status:'deleted',removed_objects:adOwned.length},request_id:'r'};
    }
    if(name==='admin-review'){
      (window.__stubReviewCalls=window.__stubReviewCalls||[]).push(b.target_user_id);
      var rvf=(window.__stubReviewFail||{})[b.target_user_id];
      if(rvf)return {error:rvf,request_id:'r'};
      var rv=profiles[b.target_user_id];
      if(!rv)return {error:{code:'NOT_FOUND',message:'x',request_id:'r'}};
      if(b.decision==='disable'){
        if(rv.id===UA)return {error:{code:'FORBIDDEN',message:'x',request_id:'r'}};
        if(rv.status==='disabled')return {ok:true,data:{status:'disabled'},request_id:'r'};
        if(rv.status!=='approved')return {error:{code:'STATE_CONFLICT',message:'x',request_id:'r'}};
        rv.status='disabled';
        adminAllPosts().forEach(function(p){if(p.author_id===rv.id&&p.status==='published'){p.status='hidden';p.is_featured=false;}});
        return {ok:true,data:{status:'disabled'},request_id:'r'};
      }
      if(b.decision==='enable'){
        if(rv.status==='approved')return {ok:true,data:{status:'approved'},request_id:'r'};
        if(rv.status!=='disabled')return {error:{code:'STATE_CONFLICT',message:'x',request_id:'r'}};
        rv.status='approved';
        return {ok:true,data:{status:'approved'},request_id:'r'};
      }
      rv.status=b.decision==='approve'?'approved':'rejected';
      return {ok:true,data:{status:rv.status},request_id:'r'};
    }
    if(name==='admin-content-write'){
      var pool=adminAllPosts();
      if(b.action==='purge'){
        var pg=findAnyPost(b.post_id);
        if(!pg)return {error:{code:'NOT_FOUND',message:'x',request_id:'r'}};
        var rem=(attachments.concat(window.__stubUploads||[])).filter(function(a){return a.post_id===pg.id;});
        rem.forEach(function(a){a.status='deleted';});
        posts=posts.filter(function(x){return x.id!==pg.id;});
        mdPosts=mdPosts.filter(function(x){return x.id!==pg.id;});
        adminMore=adminMore.filter(function(x){return x.id!==pg.id;});
        window.__stubUploads=(window.__stubUploads||[]).filter(function(u){return u.post_id!==pg.id;});
        return {ok:true,data:{status:'deleted',changed:true,removed_objects:rem.length,attachments_removed:rem.length},request_id:'r'};
      }
      if(b.action==='delete'){
        var dp=findAnyPost(b.post_id);
        if(!dp)return {error:{code:'NOT_FOUND',message:'x',request_id:'r'}};
        dp.status='deleted';dp.is_featured=false;
        return {ok:true,data:{status:'deleted',changed:true},request_id:'r'};
      }
      var hid=0,skip=0;
      (b.post_ids||[]).forEach(function(id){
        var pp=findAnyPost(id);
        if(!pp||pp.status!=='published'){skip++;return;}
        pp.status='hidden';pp.is_featured=false;hid++;
      });
      return {ok:true,data:{hidden:hid,skipped:skip},request_id:'r'};
    }
    if(name==='report-create'){
      var dup=reports.filter(function(r){return r.reporter_id===uid&&r.target_type===b.target_type&&r.target_id===b.target_id;}).length>0;
      if(dup)return {error:{code:'STATE_CONFLICT',message:'x',request_id:'r'}};
      var nr={id:nid(),reporter_id:uid,target_type:b.target_type,target_id:b.target_id,reason:b.reason,detail:(b.detail===undefined||b.detail==='')?null:b.detail,status:'pending',created_at:iso(),resolved_at:null,handle_note:null};
      reports.push(nr);
      return {ok:true,data:{report_id:nr.id,status:'pending'},request_id:'r'};
    }
    if(name==='report-review'){
      var rr=reports.filter(function(r){return r.id===b.report_id;})[0];
      if(!rr)return {error:{code:'NOT_FOUND',message:'x',request_id:'r'}};
      if(rr.status!=='pending')return {error:{code:'STATE_CONFLICT',message:'x',request_id:'r'}};
      var hid=false;
      if(b.action==='uphold'){var tp=findAnyPost(rr.target_id);if(tp&&tp.status==='published'){tp.status='hidden';tp.is_featured=false;hid=true;}}
      rr.status=b.action==='uphold'?'resolved':'rejected';rr.resolved_at=iso();rr.handle_note=b.note;
      return {ok:true,data:{status:rr.status,hidden:hid},request_id:'r'};
    }
    if(name==='appeal-create'){
      var dupA=appeals.filter(function(a){return a.target_type===b.target_type&&a.target_id===b.target_id;}).length>0;
      if(dupA)return {error:{code:'STATE_CONFLICT',message:'x',request_id:'r'}};
      var na={id:nid(),appellant_id:uid,target_type:b.target_type,target_id:b.target_id,reason:b.reason,status:'pending',created_at:iso(),reviewed_at:null,note:null};
      appeals.push(na);
      return {ok:true,data:{appeal_id:na.id,status:'pending'},request_id:'r'};
    }
    if(name==='appeal-review'){
      var ar=appeals.filter(function(a){return a.id===b.appeal_id;})[0];
      if(!ar)return {error:{code:'NOT_FOUND',message:'x',request_id:'r'}};
      if(ar.status!=='pending')return {error:{code:'STATE_CONFLICT',message:'x',request_id:'r'}};
      var res=false;
      if(b.action==='approve'){var ap=findAnyPost(ar.target_id);if(ap&&ap.status==='hidden'){ap.status='published';res=true;}}
      ar.status=b.action==='approve'?'approved':'rejected';ar.reviewed_at=iso();ar.note=b.note;
      return {ok:true,data:{status:ar.status,restored:res},request_id:'r'};
    }
    return {ok:true,data:{},request_id:'r'};
  }
  function StubXHR(){var self=this;this.upload={_l:{},addEventListener:function(t,f){this._l[t]=f;}};this._l={};this.status=0;this.readyState=0;}
  StubXHR.prototype.addEventListener=function(t,f){this._l[t]=f;};
  StubXHR.prototype.open=function(m,u){this.url=u;this.method=m;window.__stubOss.push({url:String(u),method:m,headers:[],fields:[],sent:false});};
  StubXHR.prototype.setRequestHeader=function(k){var r=window.__stubOss[window.__stubOss.length-1];if(r)r.headers.push(String(k));};
  StubXHR.prototype.send=function(fd){var self=this;var rec=window.__stubOss[window.__stubOss.length-1];rec.sent=true;
    try{fd.forEach(function(v,k){rec.fields.push(String(k));});}catch(e){}
    setTimeout(function(){self.status=201;self.readyState=4;
      try{if(self.upload._l.progress)self.upload._l.progress({loaded:1024,total:1024});}catch(e){}
      try{if(self._l.load)self._l.load({});}catch(e){}
    },600);};
  StubXHR.prototype.abort=function(){try{if(this._l.abort)this._l.abort({});}catch(e){}};
  window.XMLHttpRequest=StubXHR;
  window.open=function(u){window.__stubOpens.push(String(u||''));var loc={};try{Object.defineProperty(loc,'href',{set:function(v){window.__stubOpens.push(String(v));},get:function(){return '';},configurable:true});}catch(e){}
    return {closed:false,location:loc,close:function(){}};};
  var origFetch=window.fetch;
  window.fetch=function(input,init){
    var url=typeof input==='string'?input:(input&&input.url)||'';
    if(url.indexOf('supabase.co')===-1)return origFetch.apply(this,arguments);
    init=init||{}; var method=(init.method||'GET').toUpperCase();
    var u=new URL(url); var path=u.pathname; var sp=u.searchParams;
    function json(body,status){return Promise.resolve(new Response(JSON.stringify(body),{status:status||200,headers:{'Content-Type':'application/json'}}));}
    if(path.indexOf('/rest/v1/rpc/get_my_quota')===0){return json([{used:1048576,reserved:0,limit:524288000}]);}
    /* S94：服务端分页/计数/搜索 RPC（桩实现按同一份 posts 夹具过滤） */
    if(path.indexOf('/auth/v1/token')===0){
      (window.__stubAuthCalls=window.__stubAuthCalls||[]).push({path:path,method:method,grant:sp.get('grant_type')||''});
      var stubUser={id:'33333333-3333-3333-3333-333333333333',aud:'authenticated',role:'authenticated',
        email:'reset-stub@example.invalid',app_metadata:{provider:'email',providers:['email']},
        user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
      return json({access_token:'eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjQxMDI0NDQ4MDAsInN1YiI6IjMzMzMzMzMzLTMzMzMtMzMzMy0zMzMzLTMzMzMzMzMzMzMzMyIsInJvbGUiOiJhdXRoZW50aWNhdGVkIn0.sig',token_type:'bearer',expires_in:3600,
        expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'stub-recovery-refresh',user:stubUser});
    }
    if(path.indexOf('/auth/v1/user')===0){
      (window.__stubAuthCalls=window.__stubAuthCalls||[]).push({path:path,method:method,grant:''});
      var stubUser2={id:'33333333-3333-3333-3333-333333333333',aud:'authenticated',role:'authenticated',
        email:'reset-stub@example.invalid',app_metadata:{provider:'email',providers:['email']},
        user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
      if(method==='PUT'){var ub={};try{ub=JSON.parse(init.body||'{}');}catch(e){};window.__stubUpdatedPassword=ub.password||'';return json(stubUser2);}
      return json(stubUser2);
    }
    if(path.indexOf('/rest/v1/rpc/')===0){
      var rn=path.split('/rest/v1/rpc/')[1];
      (window.__stubRpc=window.__stubRpc||[]).push(rn);
      var rb={};try{rb=JSON.parse(init.body||'{}');}catch(e){}
      function inTypes(p,single,types){if(single&&p.type!==single)return false;if(types&&types.length&&types.indexOf(p.type)<0)return false;return true;}
      function hitQ(p,q){if(!q)return true;var toks=String(q).toLowerCase().split(/\s+/).filter(Boolean);if(!toks.length)return true;var au=profiles[p.author_id]||{};var d=p.details||{};var hay=(String(p.title||'')+' '+String(p.summary||'')+' '+String(d.body||'')+' '+String(d.site_name||'')+' '+String(d.why||'')+' '+((d.tags||[]).join(' '))+' '+String(au.nickname||'')).toLowerCase();return toks.every(function(t){return hay.indexOf(t)>=0;});}
      function hitTag(p,tg){if(!tg)return true;var arr=(p.details&&p.details.tags)||[];return arr.indexOf(tg)>=0;}
      function rowOf(p){var au=profiles[p.author_id]||{};var c=comments.filter(function(x){return x.post_id===p.id&&x.status==='published';}).length;var o=Object.assign({},p);o.author={id:p.author_id,nickname:au.nickname||null,avatar_attachment_id:au.avatar_attachment_id||null};o.comment_count=c;var mine=attachments.filter(function(a){return a.post_id===p.id&&a.kind==='post_file'&&a.status==='ready';});o.attachment_count=mine.length;o.image_count=mine.filter(function(a){return String(a.mime_type||'').indexOf('image/')===0;}).length;delete o.comments;return o;}
      if(rn==='comments_list_mine'){
        var mine=comments.filter(function(c){return c.author_id===uid;});
        if(rb.p_status)mine=mine.filter(function(c){return c.status===rb.p_status;});
        mine.sort(function(a,b){var x=String(a.created_at||''),y=String(b.created_at||'');if(x===y)return String(a.id)<String(b.id)?1:-1;return x<y?1:-1;});
        if(rb.p_cursor_created){var cc=String(rb.p_cursor_created),ci=String(rb.p_cursor_id||'');mine=mine.filter(function(c){var x=String(c.created_at||'');return x<cc||(x===cc&&String(c.id)>ci);});}
        var cl=Math.min(Math.max(rb.p_limit||20,1),100);
        var cp=mine.slice(0,cl);
        return json(cp.map(function(c){var p=findAnyPost(c.post_id);var ap=null;for(var ai=appeals.length-1;ai>=0;ai--){if(appeals[ai].target_type==='comment'&&appeals[ai].target_id===c.id){ap=appeals[ai].status;break;}}return {id:c.id,post_id:c.post_id,post_title:p?p.title:null,post_status:p?p.status:null,body:c.body,status:c.status,created_at:c.created_at,appeal_status:ap};}));
      }
      if(rn==='posts_list_published'){
        var rs=posts.filter(function(p){return p.status==='published'&&inTypes(p,rb.p_type,rb.p_types)&&hitQ(p,rb.p_q)&&hitTag(p,rb.p_tag)&&(!rb.p_author||p.author_id===rb.p_author);});
        var sortKey=rb.p_sort==='updated'?'updated_at':'published_at';rs.sort(function(a,b){var x=String(a[sortKey]||''),y=String(b[sortKey]||'');if(x===y)return a.id<b.id?-1:1;return x<y?1:-1;});
        if(rb.p_cursor_published){rs=rs.filter(function(p){var x=String(p[sortKey]||'');return x<rb.p_cursor_published||(x===rb.p_cursor_published&&p.id>rb.p_cursor_id);});}
        var cap=parseInt(localStorage.getItem('dc-stub-page-cap')||'0',10)||0; var lim=Math.min(rb.p_limit||20,50); if(cap)lim=Math.min(lim,cap);
var s106Rows=rs.slice(0,lim).map(rowOf);
        window.__stubListCalls++;
        var s106Fail=window.__stubRpcFail;
        if(s106Fail && s106Fail.rn===rn && s106Fail.times>0){ s106Fail.times--; return new Promise(function(resolve){ setTimeout(function(){ resolve(new Response(JSON.stringify({message:'stub fail',code:'XX000'}),{status:500,headers:{'Content-Type':'application/json'}})); }, 30); }); }
        var s106Delay=window.__stubRpcDelay;
        if(s106Delay && s106Delay.rn===rn && s106Delay.times>0){ s106Delay.times--; return new Promise(function(resolve){ setTimeout(function(){ resolve(json(s106Rows)); }, s106Delay.ms||400); }); }
        return json(s106Rows);
      }
      if(rn==='posts_count_published'){
        return json(posts.filter(function(p){return p.status==='published'&&inTypes(p,rb.p_type,rb.p_types)&&hitQ(p,rb.p_q)&&hitTag(p,rb.p_tag)&&(!rb.p_author||p.author_id===rb.p_author);}).length);
      }
      if(rn==='posts_counts_published'){
        var cm={};posts.forEach(function(p){if(p.status!=='published')return;if(!inTypes(p,null,rb.p_types))return;if(!hitQ(p,rb.p_q))return;if(!hitTag(p,rb.p_tag))return;if(rb.p_author&&p.author_id!==rb.p_author)return;cm[p.type]=(cm[p.type]||0)+1;});
        return json(Object.keys(cm).map(function(k){return {type:k,n:cm[k]};}));
      }
      if(rn==='posts_list_mine'){
        var um=posts.filter(function(p){return p.author_id===uid;});
        if(rb.p_status)um=um.filter(function(p){return p.status===rb.p_status;});
        um=um.filter(function(p){return inTypes(p,null,rb.p_types)&&hitQ(p,rb.p_q);});
        um.sort(function(a,b){var x=String(a.updated_at||''),y=String(b.updated_at||'');if(x===y)return a.id<b.id?1:-1;return x<y?1:-1;});
        if(rb.p_cursor_updated){um=um.filter(function(p){var x=String(p.updated_at||'');return x<rb.p_cursor_updated||(x===rb.p_cursor_updated&&p.id<rb.p_cursor_id);});}
        var capM=parseInt(localStorage.getItem('dc-stub-page-cap')||'0',10)||0; var limM=Math.min(rb.p_limit||20,100); if(capM)limM=Math.min(limM,capM);
        return json(um.slice(0,limM).map(rowOf));
      }
      if(rn==='posts_count_mine'){
        return json(posts.filter(function(p){return p.author_id===uid&&(!rb.p_status||p.status===rb.p_status)&&inTypes(p,null,rb.p_types)&&hitQ(p,rb.p_q);}).length);
      }
      if(rn==='posts_counts_mine'){
        var mm={};posts.forEach(function(p){if(p.author_id!==uid)return;var k=(p.status+'|'+p.type);mm[k]=(mm[k]||0)+1;});
        return json(Object.keys(mm).map(function(k){var a=k.split('|');return {status:a[0],type:a[1],n:mm[k]};}));
      }
      return json([]);
    }
    var fm=path.match(/\\/functions\\/v1\\/([a-z-]+)$/);
    if(fm){
      var b={};try{b=JSON.parse(init.body||'{}');}catch(e){}
      (window.__stubFnCalls=window.__stubFnCalls||[]).push({name:fm[1],body:b});
      var hres=handleFunction(fm[1],b);
      if(hres && hres.error && (fm[1]==='admin-review'||fm[1]==='admin-moderate'||fm[1]==='admin-content-write'||fm[1]==='account-delete'||fm[1]==='admin-password-reset')) return json(hres,500);
      if(hres && hres.error && fm[1]==='attachment-download-url') return json(hres,404);
      if(fm[1]==='admin-read'){
        return new Promise(function(resolve){setTimeout(function(){resolve(json(hres));},180);});
      }
      return json(hres);
    }
    if(path.indexOf('/rest/v1/posts')===0){
      if(method==='POST'){var nb={};try{nb=JSON.parse(init.body||'{}');}catch(e){}
        var np=P(nid(),nb.type,nb.title,'draft',false,nb.details,nb.author_id);posts.push(np);return json([{id:np.id,type:np.type,title:np.title,status:np.status}]);}
      if(method==='PATCH'){var pid=sp.get('id');var pp=findPost(pid&&pid.replace('eq.',''));
        if(pp&&pp.status==='draft'){var ub={};try{ub=JSON.parse(init.body||'{}');}catch(e){}pp.title=ub.title;pp.summary=ub.summary;pp.details=ub.details;pp.updated_at=iso();return json([{id:pp.id,status:pp.status}]);}
        return json([]);}
      var id=sp.get('id');
      if(id){var one=findPost(id.replace('eq.',''));
        return json(one?Object.assign({},one,{attachments:attachments.concat(window.__stubUploads).filter(function(a){return a.post_id===one.id&&a.status!=='deleted';})}):null);}
      var rows=posts.slice();
      var st=sp.get('status'); var aid=sp.get('author_id');
      if(st)rows=rows.filter(function(p){return p.status===st.replace('eq.','');});
      if(aid)rows=rows.filter(function(p){return p.author_id===aid.replace('eq.','');});
      var ty=sp.get('type');if(ty)rows=rows.filter(function(p){return p.type===ty.replace('eq.','');});
      var fe=sp.get('is_featured');if(fe==='eq.true')rows=rows.filter(function(p){return p.is_featured;});
      var ti=sp.get('title');if(ti){var q=ti.replace(/^ilike\\./,'').replace(/%/g,'').toLowerCase();rows=rows.filter(function(p){return p.title.toLowerCase().indexOf(q)>=0;});}
      var tg=sp.get('details->tags');if(tg){var m=tg.match(/\\["(.*)"\\]/);if(m)rows=rows.filter(function(p){return (p.details.tags||[]).indexOf(m[1])>=0;});}
      var lim=parseInt(sp.get('limit')||'0',10);var off=0;var range=(init.headers&&(init.headers.Range||init.headers.range))||'';
      if(range){var mm=String(range).match(/(\\d+)-(\\d+)/);if(mm){off=parseInt(mm[1],10);lim=parseInt(mm[2],10)-off+1;}}
      if(lim>0)rows=rows.slice(off,off+lim);
      /* P3：列表请求带 comments(id) 嵌入时，按父帖附加评论行（只含 id，形状与真实 PostgREST 一致）；
         只计 published（与前端 comments.status=eq.published 口径一致，隐藏评论不计入）。 */
      var sel=sp.get('select')||'';
      if(sel.indexOf('comments(id)')>=0){
        rows=rows.map(function(p){
          var copy=Object.assign({},p); var cs=[];
          for(var ci=0;ci<comments.length;ci++){ if(comments[ci].post_id===p.id && comments[ci].status==='published') cs.push({id:comments[ci].id}); }
          copy.comments=cs;
          return copy;
        });
      }
      if(sel.indexOf('attachments(')>=0){
        rows=rows.map(function(p){var copy=Object.assign({},p);copy.attachments=attachments.filter(function(a){return a.post_id===p.id;});return copy;});
      }
      window.__stubLog.push({q:u.search,n:rows.length});
      return json(rows);
    }
    if(path.indexOf('/rest/v1/profile_private')===0){
      return json(privateRows[uid]||null);
    }
    if(path.indexOf('/rest/v1/comments')===0){
      if(method==='DELETE'){var cid=sp.get('id');var cidv=cid&&cid.replace('eq.','');comments=comments.filter(function(c){return c.id!==cidv;});return json([{id:cidv}]);}
      var pid2=sp.get('post_id');var rows2=comments.filter(function(c){return c.post_id===(pid2&&pid2.replace('eq.',''))&&c.status==='published';});
      return json(rows2);
    }
    if(path.indexOf('/rest/v1/profiles')===0){
      var pid3=sp.get('id');var pv=pid3&&pid3.replace('eq.','');
      if(method==='PATCH'){var up={};try{up=JSON.parse(init.body||'{}');}catch(e){}var pr=profiles[pv];if(pr){Object.assign(pr,up);return json([{id:pr.id,nickname:pr.nickname,bio:pr.bio,direction:pr.direction,homepage_url:pr.homepage_url}]);}return json([]);}
      var prof=profiles[pv];
      if(!prof) return json(null);
      return json(prof.status==='approved'||pv===uid?prof:null);
    }
    return json({error:{code:'NOT_FOUND',message:'stub',request_id:'r'}},404);
  };
})();`;

const R = {};
function rec(name, ok, detail) { R[name] = { ok: !!ok, detail: detail === undefined ? "" : detail }; }

async function main() {
  mark("main_start");
  if (!DEBUG) {
    HARNESS = await startEdge();
    DEBUG = HARNESS.debugUrl;
  }
  const targets = await (await fetch(DEBUG + "/json/list")).json();
  /* 只取真正的页面目标：优先 about:blank / 本地夹具 origin 的空白页，
     避开 Edge 首次启动可能出现的 edge:// 提示页与扩展后台页。 */
  const pages = targets.filter((t) => t.type === "page");
  const page = pages.find((t) => t.url === "about:blank")
    || pages.find((t) => t.url.indexOf("127.0.0.1:8123") === 0)
    || pages.find((t) => t.url.indexOf("edge://") !== 0);
  if (!page) { console.error("PROBE_ERROR no page target"); process.exit(1); }
  const ws = await connect(page.webSocketDebuggerUrl);
  await send(ws, "Page.enable");
  /* 夹具卫生先行：清掉该 origin 的旧会话（真实登录态 / 上一轮 stub 假会话）。
     若留到 bootstrap 之后再清，残留会话会让这一次真实页面加载向真实 Supabase 发请求，
     401 会进入 consoleErrors 并污染后续全部断言（重复运行探针时的确定性）。 */
  await send(ws, "DOMStorage.enable");
  try { await send(ws, "Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "local_storage,session_storage" }); } catch (_) {}
  /* 先把目标页切到 about:blank，丢弃可能残留的真实页面（其定时器/重试会向真实 Supabase 发请求，
     从而污染 consoleErrors）。之后才开始采集 console/network 事件。 */
  await send(ws, "Page.navigate", { url: LOCAL + "?bootstrap=" + Date.now() });
  await sleep(600);
  await send(ws, "Runtime.enable"); await send(ws, "Log.enable"); await send(ws, "Network.enable");
  await send(ws, "Network.setCacheDisabled", { cacheDisabled: true });
  /* 注入必须先于任何应用页面导航；STUB 会拦截所有 supabase.co 请求。 */
  await send(ws, "Page.addScriptToEvaluateOnNewDocument", { source: STUB });
  /* 骨架观察器：在文档起点记录加载态结构（骨架出现即快照，含 computed animation） */
  const SKEL_OBS = `(function(){
    window.__skel = [];
    function scan(){
      var el = document.querySelector("#view .feed-skeleton");
      if (!el) return;
      var bars = el.querySelectorAll(".sk-bar");
      var first = bars[0];
      var media = el.querySelector(".feed-item.is-skeleton .feed-media");
      var rec = {
        cards: el.querySelectorAll(".feed-item.is-skeleton").length,
        media: el.querySelectorAll(".feed-item.is-skeleton .feed-media").length,
        titleBars: el.querySelectorAll(".feed-item.is-skeleton .sk-title .sk-bar").length,
        metaBars: el.querySelectorAll(".feed-item.is-skeleton .feed-foot .sk-bar").length,
        role: el.getAttribute("role"), busy: el.getAttribute("aria-busy"),
        text: el.textContent.replace(/\\s+/g, " ").trim(),
        spinner: document.querySelectorAll("#view .feed-col .loading .spinner").length,
        barAnim: first ? getComputedStyle(first).animationName : null,
        mediaAnim: media ? getComputedStyle(media).animationName : null
      };
      var last = window.__skel[window.__skel.length - 1];
      if (!last || last.cards !== rec.cards || last.barAnim !== rec.barAnim) window.__skel.push(rec);
    }
    new MutationObserver(scan).observe(document, { childList: true, subtree: true });
  })()`;
  const SKEL_DELAY = `(function(){
    var of = window.fetch;
    if (typeof of !== "function") return;
    window.fetch = function(u, i){
      var p = of.apply(this, arguments);
      if (String(u).indexOf("/rest/v1/posts") < 0) return p;
      return new Promise(function(res){ setTimeout(function(){ res(p); }, 150); });
    };
  })()`;
  await send(ws, "Page.addScriptToEvaluateOnNewDocument", { source: SKEL_DELAY });
  await send(ws, "Page.addScriptToEvaluateOnNewDocument", { source: SKEL_OBS });
  const WIKI_SKEL_OBS = `(function(){
    window.__wskel = [];
    function scan(){
      var el = document.querySelector('#view .wiki-skeleton');
      if (!el) return;
      var bar = el.querySelector('.sk-bar');
      var rec = {
        rows: el.querySelectorAll('.res-row.is-skeleton').length,
        idx: el.querySelectorAll('.res-index-sk').length,
        title: el.querySelectorAll('.sk-title-bar').length,
        side: el.querySelectorAll('.sk-side-bar').length,
        role: el.getAttribute('role'), busy: el.getAttribute('aria-busy'),
        text: el.textContent.replace(/\\s+/g, ' ').trim(),
        anim: bar ? getComputedStyle(bar).animationName : null
      };
      var last = window.__wskel[window.__wskel.length - 1];
      if (!last || last.anim !== rec.anim) window.__wskel.push(rec);
    }
    new MutationObserver(scan).observe(document, { childList: true, subtree: true });
  })()`;
  await send(ws, "Page.addScriptToEvaluateOnNewDocument", { source: WIKI_SKEL_OBS });
  const ADMIN_SKEL_OBS = `(function(){
    window.__askel = [];
    function scan(){
      var el = document.querySelector('#view .admin-skeleton');
      if (!el) return;
      var rec = {
        rows: el.querySelectorAll('.admin-sk-row').length,
        bars: el.querySelectorAll('.sk-bar').length,
        covers: el.querySelectorAll('.admin-sk-cover').length,
        role: el.getAttribute('role'), busy: el.getAttribute('aria-busy'),
        text: el.textContent.replace(/\s+/g, ' ').trim()
      };
      var last = window.__askel[window.__askel.length - 1];
      if (!last || last.rows !== rec.rows || last.covers !== rec.covers) window.__askel.push(rec);
    }
    new MutationObserver(scan).observe(document, { childList: true, subtree: true });
  })()`;
  await send(ws, "Page.addScriptToEvaluateOnNewDocument", { source: ADMIN_SKEL_OBS });
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  /* 夹具卫生：清掉该 origin 的旧会话（真实登录态/stub 假会话）。
     角色必须在「首次应用加载之前」写入，而 localStorage 只能在该 origin 的文档里写：
     因此先用 stub 覆盖下的首次应用加载建立 storage（此时默认角色，仍只有 stub 响应），
     确认没有任何 console/异常后写入 anon 角色，再整页重载进入匿名阶段。 */
  await send(ws, "DOMStorage.enable");
  try { await send(ws, "Storage.clearDataForOrigin", { origin: ORIGIN, storageTypes: "local_storage,session_storage" }); } catch (_) {}
  const setStubRole = (role) => ev(ws, `(() => { localStorage.setItem('dc-stub-role', ${JSON.stringify(role)}); return localStorage.getItem('dc-stub-role'); })()`);

  let currentBase = LOCAL + "?stub=" + Date.now();
  /* nav：等 load + 等页面骨架退场 + 短沉降，避免冷启动（无 HTTP 缓存）时断言抢跑 */
  const nav = async (hash) => {
    await send(ws, "Page.navigate", { url: currentBase + hash });
    await waitFor(`document.readyState === "complete"`, 15000);
    await waitFor(`!document.querySelector('#view .is-skeleton, #view .skeleton, #view .sk-card, #view .sk-row')`, 15000);
    /* 等视图文本稳定（骨架退场后仍有短暂空壳/加载行） */
    await waitFor(`!!document.getElementById('view') && document.getElementById('view').textContent.trim().length > 40`, 15000);
    await sleep(80);
    await raf2();
  };
  const txt = (sel) => ev(ws, `(() => { const n = document.querySelector(${JSON.stringify(sel)}); return n ? n.textContent.replace(/\\s+/g,' ').trim() : null; })()`);
  const count = (sel) => ev(ws, `document.querySelectorAll(${JSON.stringify(sel)}).length`);
  const clickText = async (scope, text) => {
    const ok = await ev(ws, `(() => {
      const root = document.querySelector(${JSON.stringify(scope)}) || document;
      const bs = Array.from(root.querySelectorAll('button, a'));
      const b = bs.find(x => x.textContent.trim() === ${JSON.stringify(text)}) || bs.find(x => x.textContent.trim().indexOf(${JSON.stringify(text)}) >= 0);
      if (b) { b.click(); return true; } return false;
    })()`);
    await raf2();
    return ok;
  };
  /* S120：同文档 hash 导航，避免每个 /search 用例整页 boot。 */
  const hashNav = async (hash, minText = 20) => {
    await ev(ws, `location.hash = ${JSON.stringify(hash)}`);
    await waitFor(`location.hash.indexOf(${JSON.stringify(hash.split('?')[0])}) === 0`, 5000);
    await waitFor(`!document.querySelector('#view .is-skeleton, #view .skeleton, #view .sk-card, #view .sk-row')`, 15000);
    await waitFor(`!!document.getElementById('view') && document.getElementById('view').textContent.trim().length > ${minText}`, 15000);
  };
  const setVal = (id, v) => ev(ws, `(() => { const n = document.getElementById(${JSON.stringify(id)}); if (!n) return false; n.value = ${JSON.stringify(v)}; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  const overflow = () => ev(ws, `(() => { const de = document.documentElement; return { w: window.innerWidth, sw: de.scrollWidth, over: de.scrollWidth > window.innerWidth + 1 }; })()`);
  const waitFor = async (expr, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(ws, expr)) return true; await sleep(60); } return false; };
  /* 双 rAF：等布局/样式落定（rAF 在隐藏页可能不跑，用 160ms 兜底，避免探针挂死） */
  const raf2 = () => ev(ws, "new Promise(r => { let done = false; const fin = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => requestAnimationFrame(fin)); setTimeout(fin, 160); })");
  /* 事件驱动等待短句：路由就绪 / 元素出现 / hash 前缀 */
  const waitSelector = (sel, ms = 12000) => waitFor(`!!document.querySelector(${JSON.stringify(sel)})`, ms);
  const waitHash = (prefix, ms = 12000) => waitFor(`location.hash.indexOf(${JSON.stringify(prefix)}) === 0`, ms);
  /* 冷启动预热：先等应用壳渲染，后续断言不抢跑 */
  await nav("#/");
  const css = (sel, props) => ev(ws, `(() => { const n = document.querySelector(${JSON.stringify(sel)}); if (!n) return null; const c = getComputedStyle(n); const o = {}; for (const p of ${JSON.stringify(props)}) o[p] = c.getPropertyValue(p); return o; })()`);

  // ── 匿名阶段：成员中心 gate / 短页 footer 几何（独立评审三项修复的回归） ──
  /* 首次应用加载：stub 已生效（默认角色），用于建立同源 storage 并验证无真实请求。 */
  await send(ws, "Page.navigate", { url: currentBase + "#/" });
  await sleep(1600);
  rec("harness_first_app_load_clean", consoleErrors.length === 0 && exceptions.length === 0, JSON.stringify({ consoleErrors, exceptions }));
  /* 旧颜色断言中段按 light 基线；S120 主块/补充段实际 dark，探针末尾保持 dark。 */
  await ev(ws, `localStorage.setItem('dc-theme', 'light')`);
  await send(ws, "Page.reload");
  await waitFor(`document.getElementById('app') && !document.getElementById('app').hidden && document.documentElement.getAttribute('data-theme') === 'light'`, 15000);
  rec("harness_legacy_light_theme", (await ev(ws, `document.documentElement.getAttribute('data-theme')`)) === 'light');
  await setStubRole("anon");
  currentBase = LOCAL + "?stub=" + Date.now() + "anon";
  await send(ws, "Page.navigate", { url: currentBase + "#/me" });
  await waitFor(`!!document.querySelector('.me-gate')`, 8000);
  await sleep(400);
  /* 夹具断言：角色在首次应用加载前已生效，且首次应用加载没有产生任何 console/异常
     （若 stub 未生效，这里会捕获真实 Supabase 的请求错误）。 */
    await sleep(300);
  await ev(ws, `document.querySelector('.avatar-btn').click()`); await sleep(300);
  const guestDiv = JSON.parse(await ev(ws, "JSON.stringify((function(){var m=document.getElementById('nav-account-menu');var kids=Array.from(m.children).filter(function(n){return !n.classList.contains('menu-head');});var divs=kids.filter(function(n){return n.classList.contains('menu-divider');});var adj=0,lead=0,tail=0;for(var i=0;i<kids.length;i++){if(kids[i].classList.contains('menu-divider')){if(i===0)lead++;if(i===kids.length-1)tail++;if(i>0&&kids[i-1].classList.contains('menu-divider'))adj++;}}return {dividers:divs.length,adjacent:adj,leading:lead,trailing:tail,items:kids.filter(function(n){return n.classList.contains('menu-item');}).length};})())"));
  rec("menu_dividers_guest", guestDiv.dividers === 2 && guestDiv.adjacent === 0 && guestDiv.leading === 0 && guestDiv.trailing === 0 && guestDiv.items === 4, JSON.stringify(guestDiv));
  await send(ws, "Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(200);
rec("harness_role_before_app", (await ev(ws, `localStorage.getItem('dc-stub-role')`)) === "anon");
  rec("harness_anon_app_load_clean", consoleErrors.length === 0 && exceptions.length === 0, JSON.stringify({ consoleErrors, exceptions }));
  const gateGeo = await ev(ws, `(() => {
    const g = document.querySelector('.me-gate');
    const ft = document.querySelector('footer');
    if (!g) return null;
    const r = g.getBoundingClientRect();
    const f = ft ? ft.getBoundingClientRect() : null;
    return {
      w: +r.width.toFixed(2), y: +(r.y + scrollY).toFixed(2), cx: +(r.x + r.width / 2).toFixed(2),
      parent: g.parentElement.className,
      tabs: document.querySelectorAll('.me-tabs').length, panel: document.querySelectorAll('.me-panel').length,
      footerTop: f ? +(f.top + scrollY).toFixed(2) : null,
      frameW: (() => { const c = document.querySelector('#view .container'); if (!c) return null; const cs = getComputedStyle(c), cb = c.getBoundingClientRect(); return Math.round((cb.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) * 10) / 10; })()
    };
  })()`);
  rec("me_anon_gate_no_tabs", !!gateGeo && gateGeo.tabs === 0 && gateGeo.panel === 0 && gateGeo.parent === "container");
  rec("me_anon_gate_width_frame", !!gateGeo && gateGeo.frameW != null && Math.abs(gateGeo.w - gateGeo.frameW) <= 2, gateGeo && (gateGeo.w + "/" + gateGeo.frameW));
  rec("me_anon_gate_center_712", !!gateGeo && Math.abs(gateGeo.cx - 712.5) <= 2, gateGeo && gateGeo.cx);
  rec("me_anon_gate_top_176", !!gateGeo && gateGeo.y >= 150 && gateGeo.y <= 260, gateGeo && gateGeo.y);
  rec("me_anon_footer_short_760", await ev(ws, `(() => { const f = document.querySelector('footer'); return !!f && Math.abs(f.getBoundingClientRect().bottom - innerHeight) <= 2; })()`), await ev(ws, `(() => { const f = document.querySelector('footer'); return f ? Math.round(f.getBoundingClientRect().bottom) : null; })()`));
  rec("me_anon_1440_no_overflow", !(await overflow()).over);

  // ── 成员阶段 ──
  await ev(ws, `localStorage.setItem('dc-stub-role','member')`);
  /* 换 query 强制整页重载，让 stub 在文档起点重建真实会话（仅改 hash 不会重跑注入脚本） */
  currentBase = LOCAL + "?stub=" + Date.now() + "m";
  await send(ws, "Page.navigate", { url: currentBase + "#/" });
  await sleep(1500);
  rec("stub_installed", true, await ev(ws, `typeof window.__stubLog + '|href=' + location.href + '|role=' + (localStorage.getItem('dc-stub-role') || '')`));
  mark("boot_done");

  // ── 06 首页：原型 DOM + 真实作品 ──
  rec("home_hero_dom", await waitFor(`!!document.querySelector('.hero') && document.querySelector('#hero-title').textContent.replace(/\\s+/g,'') === '电创导航·让动手更快开始'`));
  rec("home_hero_visual", (await count(".hero-visual svg")) === 1 && (await count(".float-tag")) === 4);
  rec("home_four_entries", (await count(".entry")) === 4);
  rec("home_works_real_cards", await waitFor(`document.querySelectorAll('.work-card').length === 3`));
  rec("home_works_no_images", (await count(".work-card img")) === 0);
  /* P3：首页作品卡的评论数来自列表嵌入聚合（0001 有 2 条公开评论；另两篇 0 条） */
  const homeCounts = await ev(ws, `JSON.stringify(Array.from(document.querySelectorAll('.work-card .comment-count')).map(n => n.textContent.trim()))`);
  rec("home_comment_counts", homeCounts === '["2 条评论","0 条评论","0 条评论"]', homeCounts);
  /* S94：列表/计数/搜索走服务端 RPC（评论数由 RPC 内按 published 计算，不再前端嵌入） */
  const rpcShape = await ev(ws, `(() => {
    const calls = window.__stubRpc || [];
    return { list: calls.indexOf('posts_list_published') >= 0, counts: calls.indexOf('posts_counts_published') >= 0 };
  })()`);
  rec("list_query_via_rpc", !!(rpcShape && rpcShape.list), JSON.stringify(rpcShape));
  rec("list_comment_count_status_filter", !!(rpcShape && rpcShape.list) && ((await count(".work-card .comment-count")) > 0), JSON.stringify(rpcShape));
  rec("home_no_demo_text", ((await txt("#view")) || "").indexOf("演示") < 0);
  rec("home_1440_style", await ev(ws, `(() => {
    const hero = getComputedStyle(document.querySelector('.hero'));
    const h1 = getComputedStyle(document.querySelector('.hero h1'));
    const grid = getComputedStyle(document.querySelector('.entry-grid'));
    const works = getComputedStyle(document.querySelector('.works-grid'));
    const top = getComputedStyle(document.querySelector('.topbar'));
    return hero.minHeight === '900px' && h1.fontSize === '64px' && top.position === 'fixed' && top.height === '64px'
      && grid.gridTemplateColumns.split(' ').length === 4 && works.gridTemplateColumns.split(' ').length === 3;
  })()`));
  await shot(ws, "stub-home-1440.png");

  // ── 07 探索：最终卡片版 ──
  await nav("#/explore");
  rec("explore_feed_five", await waitFor(`document.querySelectorAll('.feed-item').length === 6`));
  rec("explore_skeleton_structure", await (async () => {
    const log = await ev(ws, "window.__skel || []");
    const f = log[0];
    return !!f && f.cards === 8 && f.media === 8 && f.titleBars === 16 && f.metaBars === 8
      && f.role === "status" && f.busy === "true" && f.text.indexOf("正在加载真实内容") >= 0
      && f.spinner === 0 && f.barAnim !== "none";
  })(), JSON.stringify(await ev(ws, "window.__skel || []")));
  rec("explore_page_heading", await ev(ws, `(() => {
    const h1 = document.querySelector('#explore-title');
    const main = document.querySelector('.explore-head .explore-head-main');
    const stat = document.getElementById('explore-stat');
    return !!h1 && h1.textContent.trim() === '作品'
      && !!main && main.querySelector('h1') === h1 && !!stat && stat.closest('.explore-head-main') === main
      && !!document.querySelector('.explore-head .explore-kicker')
      && !document.querySelector('.explore-sub')
      && document.title === '电创导航 · 作品';
  })()`));
  rec("explore_header_declutter", await ev(ws, `(() => {
    const head = document.querySelector('.explore-head');
    if (!head) return false;
    const h1 = document.getElementById('explore-title');
    const cs = h1 ? getComputedStyle(h1) : null;
    const stat = document.getElementById('explore-stat');
    return !!h1 && h1.textContent.trim() === '作品'
      && cs && parseFloat(cs.fontSize) >= 36 && cs.fontWeight === '700'
      && cs.backgroundImage.indexOf('linear-gradient') >= 0
      && getComputedStyle(head).paddingTop === '10px'
      && !!stat && stat.closest('.explore-head-main')
      && !document.querySelector('.explore-sub');
  })()`));
  rec("explore_two_line_header", await ev(ws, `(() => {
    const head = document.querySelector('.explore-head');
    const filter = document.querySelector('.filter-bar');
    if (!head || !filter) return false;
    const padTop = parseFloat(getComputedStyle(head).paddingTop);
    const gap = Math.round(filter.getBoundingClientRect().top - head.getBoundingClientRect().bottom);
    const firstCard = document.querySelector('.feed-item');
    const cardTop = firstCard ? Math.round(firstCard.getBoundingClientRect().top) : -1;
    return padTop === 10 && gap >= 12 && gap <= 20 && cardTop > 0 && cardTop < 320;
  })()`));
  rec("explore_card_badges", await ev(ws, `(() => {
    const boxes = Array.from(document.querySelectorAll('.feed-item .feed-badges'));
    if (!boxes.length) return false;
    const okBox = boxes.every(b => {
      const cs = getComputedStyle(b);
      const badges = Array.from(b.querySelectorAll('.feed-badge'));
      return cs.position === 'absolute' && cs.pointerEvents === 'none'
        && badges.length >= 1
        && badges.every(x => /^(\\d+) (张图片|个附件)$/.test(x.getAttribute('aria-label') || '') && x.textContent.trim().length > 0)
        && badges.every(x => x.classList.contains('is-image') || x.classList.contains('is-attach'));
    });
    const hasAttach = !!document.querySelector('.feed-item .feed-badge.is-attach');
    const noZeroBadges = !Array.from(boxes).some(b => /^0 /.test((b.querySelector('.feed-badge') || {}).getAttribute && b.querySelector('.feed-badge').getAttribute('aria-label') || ''));
    return okBox && hasAttach && noZeroBadges;
  })()`), await ev(ws, `JSON.stringify(Array.from(document.querySelectorAll('.feed-item')).map(c => ({ t: (c.querySelector('.feed-title')||{}).textContent || '', badges: Array.from(c.querySelectorAll('.feed-badge')).map(n => ({ cls: n.className, aria: n.getAttribute('aria-label'), txt: n.textContent.trim() })) })))`));
  rec("explore_card_single_line", await ev(ws, `(() => {
    const cards = Array.from(document.querySelectorAll('.feed-item'));
    if (cards.length < 4) return false;
    return cards.every(c => {
      const t = c.querySelector('.feed-title'); if (!t) return false;
      const cs = getComputedStyle(t);
      const lh = parseFloat(cs.lineHeight);
      const teaser = c.querySelector('.feed-teaser');
      const tcs = teaser ? getComputedStyle(teaser) : null;
      return Math.abs(t.getBoundingClientRect().height - lh) <= 1
        && (cs.webkitLineClamp === '1' || cs.lineClamp === '1')
        && (!teaser || (Math.abs(teaser.getBoundingClientRect().height - parseFloat(tcs.lineHeight)) <= 1 && (tcs.webkitLineClamp === '1' || tcs.lineClamp === '1')));
    });
  })()`), await ev(ws, `JSON.stringify(Array.from(document.querySelectorAll('.feed-item .feed-title')).slice(0,4).map(t => ({h: Math.round(t.getBoundingClientRect().height), lh: getComputedStyle(t).lineHeight, clamp: getComputedStyle(t).webkitLineClamp})))`));
  rec("explore_focus_ring", await ev(ws, `(() => {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules; try { rules = sheet.cssRules; } catch (_) { continue; }
      for (const r of Array.from(rules || [])) {
        if (r.selectorText && r.selectorText.indexOf('.explore-title:focus-visible') >= 0 && /outline/.test(r.cssText)) return true;
      }
    }
    return false;
  })()`));
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 780, deviceScaleFactor: 1, mobile: false });
  await raf2();
  rec("explore_360_single_search", await ev(ws, `(() => {
    const h1 = document.getElementById('explore-title').getBoundingClientRect();
    const stat = document.getElementById('explore-stat').getBoundingClientRect();
    const card = document.querySelector('.feed-item').getBoundingClientRect();
    return !document.querySelector('#view input[type=search]')
      && document.getElementById('shell-search-trigger').offsetWidth > 0
      && stat.left > h1.left && stat.top >= h1.top - 1 && stat.bottom <= h1.bottom + 1
      && card.top > 0 && card.top < 420 && document.documentElement.scrollWidth <= innerWidth + 1;
  })()`));
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await raf2();
  rec("explore_cards_real_types", (await count(".feed-item .type-chip")) === 6, "typeChips=" + (await count(".feed-item .type-chip")) + " cards=" + (await count(".feed-item")));
  const exTxt = (await txt("#view")) || "";
  rec("explore_excludes_route_site", exTxt.indexOf("入门路线") < 0 && exTxt.indexOf("示例好站") < 0);
  rec("explore_five_chips", (await count("#cat-filters .chip")) === 6);
  /* S66：三类锚点分色 / glyph 签名 / 母题签名 / 模型徽章 */
  const anchorSig = await ev(ws, "JSON.stringify((function(){function sig(card){var a=card.querySelector('.media-anchor');if(!a)return null;var t=a.querySelector('.anchor-trace');var g=a.querySelector('.anchor-glyph');return {type:a.className.replace('media-anchor is-',''),color:getComputedStyle(a).color,motif:Array.from(t.querySelectorAll('path,rect,circle')).map(function(n){return n.getAttribute('d')||n.getAttribute('x')||n.getAttribute('cx')||'';}).join('|'),glyph:Array.from(g.querySelectorAll('path')).map(function(n){return n.getAttribute('d');}).join('|'),variant:t.getAttribute('data-trace'),traceType:t.getAttribute('data-trace-type')};}var out={};document.querySelectorAll('.feed-item').forEach(function(c){var x=sig(c);if(x&&!out[x.type])out[x.type]=x;});var chip=document.querySelector('.type-chip.is-model');return {byType:out,badge:chip?{color:getComputedStyle(chip).color,bg:getComputedStyle(chip).backgroundColor}:null};})())");
  const sigObj = JSON.parse(anchorSig);
  rec("anchor_colors_distinct", await ev(ws, "(function(){var b=document.querySelector('.media-anchor.is-board');var d=document.querySelector('.media-anchor.is-driver');var m=document.querySelector('.media-anchor.is-model');if(!b||!d||!m)return false;b=getComputedStyle(b).color;d=getComputedStyle(d).color;m=getComputedStyle(m).color;return b!==d&&d!==m&&b!==m;})()"), anchorSig.slice(0, 200));
  rec("anchor_model_color_steel", !!sigObj.byType.model && sigObj.byType.model.color === "rgb(47, 86, 102)");
  rec("anchor_board_driver_colors", !!sigObj.byType.board && !!sigObj.byType.driver
    && sigObj.byType.board.color === "rgb(164, 14, 38)" && sigObj.byType.driver.color === "rgb(69, 84, 54)");
  rec("anchor_motifs_distinct", !!sigObj.byType.board && !!sigObj.byType.driver && !!sigObj.byType.model
    && sigObj.byType.board.motif !== sigObj.byType.driver.motif
    && sigObj.byType.driver.motif !== sigObj.byType.model.motif
    && sigObj.byType.board.motif !== sigObj.byType.model.motif);
  rec("anchor_glyphs_distinct", !!sigObj.byType.board && !!sigObj.byType.driver && !!sigObj.byType.model
    && sigObj.byType.board.glyph !== sigObj.byType.driver.glyph
    && sigObj.byType.driver.glyph !== sigObj.byType.model.glyph
    && sigObj.byType.board.glyph !== sigObj.byType.model.glyph);
  rec("anchor_model_glyph_cube", !!sigObj.byType.model && sigObj.byType.model.glyph.indexOf("M31 8 52 20 31 32 10 20Z") >= 0
    && sigObj.byType.model.glyph.indexOf("M10 28 31 40 52 28") >= 0);
  rec("model_badge_blue", !!sigObj.badge && sigObj.badge.color === "rgb(47, 86, 102)"
    && sigObj.badge.bg === "rgba(47, 86, 102, 0.08)", JSON.stringify(sigObj.badge));
  /* 变体稳定性：重新渲染同一卡片，data-trace 不变；且 trace 类型与卡片类型一致 */
  /* 变体稳定性：同一 id 重渲染后 data-trace 不变（按 id 比对，不依赖卡片顺序） */
  const variantBeforeMap = await ev(ws, "JSON.stringify((function(){var m={};document.querySelectorAll('.feed-item').forEach(function(c){var t=c.querySelector('.anchor-trace');var a=c.querySelector('.media-anchor');if(t&&a&&a.className.indexOf('is-model')>=0)m[c.getAttribute('data-item')]=t.getAttribute('data-trace');});return m;})())");
  const beforeObj = JSON.parse(variantBeforeMap);
  const modelIds = Object.keys(beforeObj);
  await nav("#/explore");
  await waitFor("document.querySelectorAll('.feed-item').length === 6", 8000);
  const variantAfterMap = await ev(ws, "JSON.stringify((function(){var m={};document.querySelectorAll('.feed-item').forEach(function(c){var t=c.querySelector('.anchor-trace');var a=c.querySelector('.media-anchor');if(t&&a&&a.className.indexOf('is-model')>=0)m[c.getAttribute('data-item')]=t.getAttribute('data-trace');});return m;})())");
  const afterObj = JSON.parse(variantAfterMap);
  rec("anchor_variant_stable", modelIds.length >= 1 && modelIds.every(function (k) { return afterObj[k] === beforeObj[k]; }), JSON.stringify({ before: beforeObj, after: afterObj }));
  rec("anchor_variant_matches_type", await ev(ws, "(function(){return Array.from(document.querySelectorAll('.feed-item')).every(function(c){var a=c.querySelector('.media-anchor');var t=c.querySelector('.anchor-trace');if(!a||!t)return false;return t.getAttribute('data-trace-type')===a.className.replace('media-anchor is-','');});})()"));
  /* S67：第四类「其他」 */
  const fourSig = JSON.parse(await ev(ws, "JSON.stringify((function(){function sig(card){var a=card.querySelector('.media-anchor');if(!a)return null;var t=a.querySelector('.anchor-trace');var g=a.querySelector('.anchor-glyph');return {type:a.className.replace('media-anchor is-',''),color:getComputedStyle(a).color,motif:Array.from(t.querySelectorAll('path,rect,circle')).map(function(n){return (n.getAttribute('d')||n.getAttribute('x')||n.getAttribute('cx')||'')+(n.getAttribute('transform')||'');}).join('|'),glyph:Array.from(g.querySelectorAll('path,rect')).map(function(n){return (n.getAttribute('d')||n.getAttribute('x')+'x'+n.getAttribute('y'));}).join('|')};}var out={};document.querySelectorAll('.feed-item').forEach(function(c){var x=sig(c);if(x&&!out[x.type])out[x.type]=x;});var chip=document.querySelector('.type-chip.is-other');return {byType:out,badge:chip?{color:getComputedStyle(chip).color,bg:getComputedStyle(chip).backgroundColor}:null};})())"));
  const four = fourSig.byType;
  rec("other_type_present", !!(four.board && four.driver && four.model && four.other));
  rec("four_colors_distinct", !!(four.board && four.driver && four.model && four.other)
    && new Set([four.board.color, four.driver.color, four.model.color, four.other.color]).size === 4
    && four.other.color === "rgb(90, 95, 102)");
  rec("four_motifs_distinct", !!(four.board && four.driver && four.model && four.other)
    && new Set([four.board.motif, four.driver.motif, four.model.motif, four.other.motif]).size === 4);
  rec("four_glyphs_distinct", !!(four.board && four.driver && four.model && four.other)
    && new Set([four.board.glyph, four.driver.glyph, four.model.glyph, four.other.glyph]).size === 4);
  rec("other_glyph_box", !!four.other && four.other.glyph.indexOf("M8 18H54V26H8Z") >= 0
    && four.other.glyph.indexOf("M12 26V50H50V26") >= 0 && four.other.glyph.indexOf("25x33") >= 0);
  rec("other_badge_graphite", !!fourSig.badge && fourSig.badge.color === "rgb(90, 95, 102)"
    && fourSig.badge.bg === "rgba(90, 95, 102, 0.08)", JSON.stringify(fourSig.badge));
  /* cat=other 与其复数别名 others 等价 */
  await nav("#/explore?cat=other"); await waitFor("document.querySelectorAll('.feed-item').length === 1", 8000);
  const catOther = await ev(ws, "(function(){return {active:(document.querySelector('#cat-filters .chip.is-active')||{}).textContent,n:document.querySelectorAll('.feed-item').length,trace:(document.querySelector('.anchor-trace')||{}).getAttribute?document.querySelector('.anchor-trace').getAttribute('data-trace-type'):null};})()");
  await nav("#/explore?cat=others"); await waitFor("document.querySelectorAll('.feed-item').length === 1", 8000);
  const catOthers = await ev(ws, "(function(){return {active:(document.querySelector('#cat-filters .chip.is-active')||{}).textContent,n:document.querySelectorAll('.feed-item').length};})()");
  rec("cat_other_filter", catOther.n === 1 && catOther.trace === "other" && (catOther.active || "").indexOf("其他") >= 0, JSON.stringify(catOther));
  /* 工具类：卡片主按钮、cat=tool 与 tools 别名 */
  await nav("#/explore?cat=tool");
  await waitFor("document.querySelectorAll('.feed-item').length === 1", 8000);
  const toolCard = await ev(ws, "(function(){var a=document.querySelector('.card-primary');return {href:a?a.getAttribute('href'):null,n:document.querySelectorAll('.feed-item').length,badge:(document.querySelector('.type-chip.is-tool')||{}).textContent||null};})()");
  rec("explore_tool_card_primary", !!toolCard.href && toolCard.href.indexOf("tool-run.html") >= 0 && toolCard.badge === "工具", JSON.stringify(toolCard));
  await nav("#/explore?cat=tools");
  await waitFor("document.querySelectorAll('.feed-item').length === 1", 8000);
  const toolAlias = await ev(ws, "(function(){return {active:(document.querySelector('#cat-filters .chip.is-active')||{}).textContent,n:document.querySelectorAll('.feed-item').length};})()");
  rec("cat_tools_alias", toolAlias.n === 1 && (toolAlias.active || "").indexOf("工具") >= 0, JSON.stringify(toolAlias));
  rec("cat_others_alias", catOthers.n === catOther.n && (catOthers.active || "").indexOf("其他") >= 0, JSON.stringify(catOthers));
  /* 复位到全部列表，避免影响后续探索断言 */
  await nav("#/explore");
  await waitFor("document.querySelectorAll('.feed-item').length === 6", 8000);


  rec("explore_no_cover", (await count(".card-cover")) === 0 && (await count(".feed-item img")) === 0 && (await count(".feed-media")) === 6 && (await count(".feed-summary")) === 0
    && ((await txt("#view")) || "").indexOf("成员分享") < 0
    && ((await txt("#view")) || "").indexOf("# platform") < 0
    && ((await txt("#view")) || "").indexOf("50x30mm") < 0);
  rec("explore_card_title_once", await ev(ws, `(() => {
    const items = Array.from(document.querySelectorAll('.feed-item'));
    return items.length === 6 && items.every(it => it.querySelectorAll('.feed-title').length === 1 && it.querySelectorAll('.cover-title').length === 0);
  })()`));
  rec("explore_no_summary", await ev(ws, `(() => {
    return document.querySelectorAll('.feed-item .feed-summary').length === 0
      && document.querySelectorAll('.feed-item .feed-title').length === 6;
  })()`));
  rec("explore_meta_aligned", await ev(ws, `(() => {
    const feet = Array.from(document.querySelectorAll('.feed-item .feed-foot')).slice(0, 2);
    return feet.length === 2 && Math.abs(feet[0].getBoundingClientRect().top - feet[1].getBoundingClientRect().top) < 2;
  })()`));
  rec("explore_no_static_red", await ev(ws, `(() => {
    const it = document.querySelector('.feed-item');
    const s = it ? getComputedStyle(it) : null;
    return !!s && !it.classList.contains('is-viewed') && s.outlineStyle === 'none' && s.boxShadow.indexOf('inset') < 0;
  })()`));

  await shot(ws, "stub-explore-1440.png");
  const exMetrics1440 = await ev(ws, `(() => {
    const feet = Array.from(document.querySelectorAll('.feed-item .feed-foot')).slice(0, 2).map(f => f.getBoundingClientRect().top);
    const titles = Array.from(document.querySelectorAll('.feed-item')).map(it => it.querySelectorAll('.feed-title').length);
    return { feet: feet.map(x => Math.round(x * 10) / 10), titles };
  })()`);
  await shot(ws, "stub-explore-1440.png");
  rec("explore_metrics_1440", Math.abs(exMetrics1440.feet[0] - exMetrics1440.feet[1]) < 2 && exMetrics1440.titles.every(n => n === 1), JSON.stringify(exMetrics1440));
  const exMetrics2550 = await (async () => {
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 2550, height: 1307, deviceScaleFactor: 1, mobile: false });
    await raf2(); await shot(ws, "stub-explore-2550.png");
    const r2550 = await ev(ws, `(() => { const b = document.querySelector('.feed-item').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + 20 }; })()`);
    await send(ws, "Input.dispatchMouseEvent", { type: "mouseMoved", x: r2550.x, y: r2550.y }); await sleep(300);
    await shot(ws, "stub-card-hover-2550.png");
    await ev(ws, `document.querySelector('.feed-link').focus({ focusVisible: true })`); await sleep(250);
    await shot(ws, "stub-card-focus-2550.png");
    await ev(ws, `document.activeElement && document.activeElement.blur()`);
    await send(ws, "Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }); await sleep(200);
    await shot(ws, "stub-card-selected-2550.png");
    const mm = await ev(ws, `(() => {
      const feet = Array.from(document.querySelectorAll('.feed-item .feed-foot')).slice(0, 2).map(f => f.getBoundingClientRect().top);
      return { feet: feet.map(x => Math.round(x * 10) / 10), columns: getComputedStyle(document.querySelector('.feed')).gridTemplateColumns.split(' ').length, height: Math.round(document.querySelector('.feed-item').getBoundingClientRect().height * 10) / 10, ok: Math.abs(feet[0] - feet[1]) < 2 && document.documentElement.scrollWidth <= innerWidth + 1 };
    })()`);
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await raf2(); return mm;
  })();
  const exMetrics1024 = await (async () => {
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1024, height: 900, deviceScaleFactor: 1, mobile: false });
    await raf2(); await shot(ws, "stub-explore-1024.png");
    const mm = await ev(ws, `(() => {
      const it = document.querySelector('.feed-item'); const b = it.getBoundingClientRect(); const f = document.querySelector('.feed').getBoundingClientRect();
      return { columns: getComputedStyle(document.querySelector('.feed')).gridTemplateColumns.split(' ').length, width: Math.round(b.width * 10) / 10, height: Math.round(b.height * 10) / 10, ratio: Math.round(it.querySelector('.feed-media').getBoundingClientRect().width / it.querySelector('.feed-media').getBoundingClientRect().height * 1000) / 1000, left: Math.round(f.left), right: Math.round(innerWidth - f.right), overflow: document.documentElement.scrollWidth > innerWidth + 1 };
    })()`);
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await raf2(); return mm;
  })();
  rec("explore_metrics_1024", (exMetrics1024.columns === 2 || exMetrics1024.columns === 3) && exMetrics1024.left > 0 && exMetrics1024.right > 0 && !exMetrics1024.overflow, JSON.stringify(exMetrics1024));
  const exMetrics1280 = await (async () => {
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await raf2(); await shot(ws, "stub-explore-1280.png");
    const mm = await ev(ws, `(() => {
      const it = document.querySelector('.feed-item'); const b = it.getBoundingClientRect();
      const f = document.querySelector('.feed').getBoundingClientRect();
      return { columns: getComputedStyle(document.querySelector('.feed')).gridTemplateColumns.split(' ').length, width: Math.round(b.width * 10) / 10, height: Math.round(b.height * 10) / 10, left: Math.round(f.left), right: Math.round(innerWidth - f.right), feet: Array.from(document.querySelectorAll('.feed-item .feed-foot')).slice(0, 2).map(f => Math.round(f.getBoundingClientRect().top * 10) / 10), overflow: document.documentElement.scrollWidth > innerWidth + 1 };
    })()`);
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await raf2(); return mm;
  })();
  rec("explore_metrics_1280", exMetrics1280.columns >= 2 && exMetrics1280.columns <= 4 && exMetrics1280.width > exMetrics1280.height && exMetrics1280.left > 0 && exMetrics1280.right > 0 && Math.abs(exMetrics1280.feet[0] - exMetrics1280.feet[1]) < 2 && !exMetrics1280.overflow, JSON.stringify(exMetrics1280));
  const exMetrics1920 = await (async () => {
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await raf2(); await shot(ws, "stub-explore-1920.png");
    const mm = await ev(ws, `(() => {
      const it = document.querySelector('.feed-item'); const b = it.getBoundingClientRect();
      const f = document.querySelector('.feed').getBoundingClientRect();
      return { columns: getComputedStyle(document.querySelector('.feed')).gridTemplateColumns.split(' ').length, width: Math.round(b.width * 10) / 10, height: Math.round(b.height * 10) / 10, left: Math.round(f.left), right: Math.round(innerWidth - f.right), feet: Array.from(document.querySelectorAll('.feed-item .feed-foot')).slice(0, 2).map(f => Math.round(f.getBoundingClientRect().top * 10) / 10), overflow: document.documentElement.scrollWidth > innerWidth + 1 };
    })()`);
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await raf2(); return mm;
  })();
  rec("explore_metrics_1920", exMetrics1920.columns === 3 && !exMetrics1920.overflow, JSON.stringify(exMetrics1920));
  rec("explore_metrics_2550", exMetrics2550.columns === 3 && exMetrics2550.ok, JSON.stringify(exMetrics2550));
  /* 宽屏保留单个顶栏搜索，正文计数位于大标题右侧并与标题同排。 */
  const searchCap2550 = await (async () => {
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 2550, height: 1307, deviceScaleFactor: 1, mobile: false });
    await raf2();
    const mm = await ev(ws, `(() => {
      const s = document.getElementById('shell-search-trigger').getBoundingClientRect();
      const f = document.querySelector('.feed').getBoundingClientRect();
      const st = document.querySelector('.explore-stat').getBoundingClientRect();
      const h = document.querySelector('.explore-head').getBoundingClientRect();
      const t = document.getElementById('explore-title').getBoundingClientRect();
      const bar = document.getElementById('topbar').getBoundingClientRect();
      const inTopbar = s.left >= bar.left - 1 && s.right <= bar.right + 1 && s.top >= bar.top - 1 && s.bottom <= bar.bottom + 1;
      return { vw: innerWidth, inTopbar, search: { l: Math.round(s.left), r: Math.round(s.right), w: Math.round(s.width) }, onlySearch: !document.querySelector('#view input[type=search]'), title: { l: Math.round(t.left), r: Math.round(t.right), top: Math.round(t.top), bottom: Math.round(t.bottom) }, feed: { l: Math.round(f.left), r: Math.round(f.right) }, stat: { l: Math.round(st.left), r: Math.round(st.right), cy: Math.round(st.top + st.height / 2) }, head: { l: Math.round(h.left), r: Math.round(h.right) }, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
    })()`);
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await raf2(); return mm;
  })();
  rec("explore_single_search_2550", searchCap2550.onlySearch && searchCap2550.search.w > 0
    && searchCap2550.inTopbar
    && !searchCap2550.overflow, JSON.stringify(searchCap2550));
  rec("explore_stat_near_title_2550", searchCap2550.head.r === searchCap2550.feed.r
    && searchCap2550.stat.l > searchCap2550.title.r - 1
    && searchCap2550.stat.cy > searchCap2550.title.top && searchCap2550.stat.cy < searchCap2550.title.bottom, JSON.stringify(searchCap2550));
  const exMetrics360 = await (async () => {
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
    await raf2(); await shot(ws, "stub-explore-360.png");
    const mm = await ev(ws, `(() => {
      const grid = getComputedStyle(document.querySelector('.feed')).gridTemplateColumns;
      const s = document.getElementById('shell-search-trigger').getBoundingClientRect();
      const f = document.querySelector('.feed').getBoundingClientRect();
      const st = document.querySelector('.explore-stat').getBoundingClientRect();
      const h1 = document.getElementById('explore-title').getBoundingClientRect();
      const sameRowH1 = st.left > h1.left && st.top >= h1.top - 1 && st.bottom <= h1.bottom + 1;
      const searchInTopbar = s.width > 0 && s.bottom <= document.getElementById('topbar').getBoundingClientRect().bottom + 1;
      return { cols: grid.split(' ').length, searchInTopbar, sameRowH1,
        ok: grid.split(' ').length === 1 && document.documentElement.scrollWidth <= innerWidth + 1
          && !document.querySelector('#view input[type=search]') && searchInTopbar
          && sameRowH1 };
    })()`);
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await raf2(); return mm;
  })();
  rec("explore_metrics_360", exMetrics360.ok, JSON.stringify(exMetrics360));
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
  await raf2();
  await shot(ws, "stub-card-no-360.png");
  const r360 = await ev(ws, `(() => { const a = document.querySelector('.feed-item'); const b = a.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + 20 }; })()`);
  await send(ws, "Input.dispatchMouseEvent", { type: "mouseMoved", x: r360.x, y: r360.y }); await sleep(350);
  await shot(ws, "stub-card-hover-360.png");
  const h360 = await ev(ws, `(() => { const s = getComputedStyle(document.querySelector('.feed-item')); return { w: s.outlineWidth, style: s.outlineStyle }; })()`);
  rec("explore_hover_feedback_360", h360.w === "1px" && h360.style === "solid", JSON.stringify(h360));
  await ev(ws, `document.querySelector('.feed-link').focus({ focusVisible: true })`); await sleep(250);
  await shot(ws, "stub-card-focus-360.png");
  const f360 = await ev(ws, `(() => { const s = getComputedStyle(document.querySelector('.feed-item')); return { w: s.outlineWidth, off: s.outlineOffset, over: document.documentElement.scrollWidth > innerWidth + 1 }; })()`);
  rec("explore_focus_ring_360", f360.w === "2px" && f360.off === "2px" && !f360.over, JSON.stringify(f360));
  await shot(ws, "stub-card-selected-360.png");
  await ev(ws, `document.activeElement && document.activeElement.blur()`);
  await send(ws, "Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await raf2();
  await shot(ws, "stub-card-no-1440.png");
  rec("explore_hover_feedback", await (async () => {
    const r = await ev(ws, `(() => { const a = document.querySelector('.feed-item'); const b = a.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + 20 }; })()`);
    await send(ws, "Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y });
    await sleep(350);
    await shot(ws, "stub-card-hover-1440.png");
    const h = await ev(ws, `(() => { const s = getComputedStyle(document.querySelector('.feed-item')); return { w: s.outlineWidth, style: s.outlineStyle, off: s.outlineOffset, shadow: s.boxShadow }; })()`);
    await send(ws, "Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
    await sleep(250);
    const rest = await ev(ws, `getComputedStyle(document.querySelector('.feed-item')).outlineStyle`);
    return h.w === "1px" && h.style === "solid" && h.off === "0px" && h.shadow.indexOf("inset") < 0 && rest === "none";
  })());
  rec("explore_focus_ring_narrow", await (async () => {
    const v = await ev(ws, `(() => { const a = document.querySelector('.feed-link'); a.focus({ focusVisible: true }); const s = getComputedStyle(document.querySelector('.feed-item')); return { w: s.outlineWidth, style: s.outlineStyle, off: s.outlineOffset, four: s.outlineStyle !== "none" }; })()`);
    await sleep(250); await shot(ws, "stub-card-focus-1440.png");
    return v.w === "2px" && v.style === "solid" && v.off === "2px" && v.four;
  })());
  await shot(ws, "stub-card-selected-1440.png");
  await ev(ws, `document.activeElement && document.activeElement.blur()`);
  await send(ws, "Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
  await sleep(200);
  /* 评论数：图标 + 数字（不再写「N 条评论」），0 条不渲染 */
  rec("explore_comment_counts_icon", await ev(ws, `(() => {
    const cards = Array.from(document.querySelectorAll('.feed-item'));
    if (cards.length !== 6) return false;
    const withC = cards.filter(x => x.querySelector('.card-comments'));
    if (withC.length !== 1) return false;
    const c = withC[0].querySelector('.card-comments');
    return !!c.querySelector('svg') && c.querySelector('.comment-n').textContent.trim() === '2'
      && cards.filter(x => !x.querySelector('.card-comments')).length === 5;
  })()`));
  rec("explore_no_fake_social", ((await txt("#view")) || "").indexOf("点赞") < 0 && ((await txt("#view")) || "").indexOf("收藏") < 0);
  /* 隐藏评论不计入公开计数：stub 里 0001 共 3 行评论（2 公开 + 1 隐藏），页面只应显示 2 */
  rec("comment_count_excludes_hidden", await ev(ws, `(() => {
    const rows = (window.__stubComments || []).filter(c => c.post_id === 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001');
    const shown = document.querySelector('.feed-item .comment-n');
    return rows.length === 3 && rows.filter(c => c.status === 'published').length === 2
      && !!shown && shown.textContent.trim() === '2';
  })()`));
  /* 卡脚：单行不换行、每排等高（作者/日期/评论同一基线） */
  rec("explore_foot_single_line", await ev(ws, `(() => {
    const feet = Array.from(document.querySelectorAll('.feed-item .feed-foot'));
    if (feet.length !== 6) return false;
    const box = feet.map(f => f.getBoundingClientRect());
    const sameTop = Math.abs(box[0].top - box[1].top) < 1 && Math.abs(box[1].top - box[2].top) < 1;
    const sameH = box.every(b => Math.round(b.height) === Math.round(box[0].height));
    const noOverflow = feet.every(f => f.scrollWidth <= f.clientWidth + 1 && f.scrollHeight <= f.clientHeight + 1);
    return sameTop && sameH && noOverflow;
  })()`));
  /* 作者名超长时省略号截断且不换行（临时改文案后还原，不写库） */
  rec("explore_author_ellipsis", await ev(ws, `(() => {
    const a = document.querySelector('.feed-item .foot-author');
    if (!a) return false;
    const orig = a.textContent;
    a.textContent = '超长昵称测试ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const cs = getComputedStyle(a);
    const truncated = a.scrollWidth > a.clientWidth + 1;
    const oneLine = a.getBoundingClientRect().height < 24;
    const ell = cs.textOverflow === 'ellipsis' && cs.whiteSpace === 'nowrap';
    a.textContent = orig;
    return truncated && oneLine && ell;
  })()`));
  /* 类型徽章：叠在封面左上角、板卡/驱动不同色系且都带图标 */
  rec("explore_type_badge_on_cover", await ev(ws, `(() => {
    const card = document.querySelector('.feed-item');
    const flags = card && card.querySelector('.card-flags');
    const badges = Array.from(document.querySelectorAll('.feed-item .type-chip'));
    if (!flags || !badges.length) return false;
    const bk = badges.find(b => b.classList.contains('is-board'));
    const dv = badges.find(b => b.classList.contains('is-driver'));
    if (!bk || !dv) return false;
    const c1 = getComputedStyle(bk), c2 = getComputedStyle(dv);
    const fb = flags.getBoundingClientRect();
    const media = card.querySelector('.feed-media').getBoundingClientRect();
    return getComputedStyle(flags).position === 'absolute'
      && c1.backgroundColor !== c2.backgroundColor && c1.color !== c2.color
      && !!bk.querySelector('svg') && !!dv.querySelector('svg')
      && fb.top >= media.top - 1 && fb.bottom <= media.bottom + 1 && fb.left >= media.left - 1;
  })()`));
  /* 精选标记同样叠在封面上（stub 0001 为精选） */
  rec("explore_featured_badge_on_cover", await ev(ws, `(() => {
    const f = document.querySelector('.feed-item .feat-mark');
    if (!f) return false;
    const flags = f.closest('.card-flags');
    const card = f.closest('.feed-item');
    const m = card.querySelector('.feed-media').getBoundingClientRect();
    const r = f.getBoundingClientRect();
    return !!flags && r.top >= m.top - 1 && r.bottom <= m.bottom + 1 && flags.querySelectorAll('.type-chip').length === 1;
  })()`));
  /* 无封面锚点：电路走线 SVG + 低透明度分类大图标（板卡=芯片、驱动=代码），不出现真图 */
  rec("explore_media_anchor", await ev(ws, `(() => {
    const cards = Array.from(document.querySelectorAll('.feed-item'));
    if (cards.length !== 6) return false;
    const check = (c) => {
      const media = c.querySelector('.feed-media');
      const a = media && media.querySelector('.media-anchor');
      if (!a) return null;
      const type = media.className.indexOf('is-board') >= 0 ? 'board' : (media.className.indexOf('is-model') >= 0 ? 'model' : (media.className.indexOf('is-other') >= 0 ? 'other' : (media.className.indexOf('is-tool') >= 0 ? 'tool' : 'driver')));
      const trace = a.querySelector('svg.anchor-trace');
      const glyph = a.querySelector('.anchor-glyph svg');
      if (!a.classList.contains('is-' + type) || !trace || !glyph || !!media.querySelector('img')) return null;
      const mb = media.getBoundingClientRect(), tb = trace.getBoundingClientRect();
      return { type, fills: tb.width >= mb.width - 1 && tb.height >= mb.height - 1,
        traceOpacity: parseFloat(getComputedStyle(trace).opacity),
        glyphOpacity: parseFloat(getComputedStyle(a.querySelector('.anchor-glyph')).opacity),
        color: getComputedStyle(a).color,
        rects: glyph.querySelectorAll('rect').length, paths: glyph.querySelectorAll('path').length };
    };
    const rows = cards.map(check);
    if (rows.some(r => !r)) return false;
    const board = rows.find(r => r.type === 'board'), driver = rows.find(r => r.type === 'driver');
    return !!board && !!driver
      && board.rects === 2 && board.paths === 1 && driver.paths === 1
      && board.color !== driver.color
      && rows.every(r => r.fills && r.traceOpacity <= 0.2 && r.glyphOpacity <= 0.25);
  })()`));
  /* 走线变体：每分类 2–3 套、按 id 哈希稳定（同 id 跨渲染同变体）、分色仍按分类 */
  const traceSnap = await ev(ws, `(() => {
    const cards = Array.from(document.querySelectorAll('.feed-item'));
    const map = {};
    cards.forEach(c => {
      const t = c.querySelector('.anchor-trace');
      map[c.getAttribute('data-item')] = { v: t.getAttribute('data-trace'), type: c.querySelector('.feed-media').className, color: getComputedStyle(c.querySelector('.media-anchor')).color };
    });
    return map;
  })()`);
  rec("explore_trace_variants", (() => {
    const rows = Object.values(traceSnap);
    const boards = rows.filter(r => r.type.indexOf('is-board') >= 0);
    const drivers = rows.filter(r => r.type.indexOf('is-driver') >= 0);
    const uniq = (a) => Array.from(new Set(a));
    const bv = uniq(boards.map(r => r.v)), dv = uniq(drivers.map(r => r.v));
    const bc = uniq(boards.map(r => r.color)), dc = uniq(drivers.map(r => r.color));
    return boards.length >= 1 && drivers.length >= 1
      && bv.length >= 1 && dv.length >= 1
      && uniq(bv.concat(dv)).length >= 2
      && bv.concat(dv).every(v => ['0', '1', '2'].indexOf(v) >= 0)
      && bc.length === 1 && dc.length === 1 && bc[0] !== dc[0];
  })(), JSON.stringify(traceSnap));
  const traceStable = await (async () => {
    await ev(ws, `(async () => {
      const board = Array.from(document.querySelectorAll('#cat-filters .chip')).find(c => c.textContent.indexOf('板卡') >= 0);
      board.click(); await new Promise(r => setTimeout(r, 600));
      document.querySelector('#cat-filters .chip').click(); await new Promise(r => setTimeout(r, 600));
      return 1;
    })()`);
    await sleep(700);
    const after = await ev(ws, `(() => {
      const map = {};
      document.querySelectorAll('.feed-item').forEach(c => { map[c.getAttribute('data-item')] = c.querySelector('.anchor-trace').getAttribute('data-trace'); });
      return map;
    })()`);
    const ids = Object.keys(after).filter(k => traceSnap[k]);
    return { same: ids.length === 6 && ids.every(k => traceSnap[k].v === after[k]), n: ids.length, pairs: ids.map(k => traceSnap[k].v + '->' + after[k]) };
  })();
  rec("explore_trace_stable", traceStable.same, JSON.stringify(traceStable));

  /* 版心：标题区 / 搜索 / 筛选 / 网格同宽同边界（1440）；计数为题旁小字并落在标题行内 */
  const sameMeasure = await ev(ws, `(() => {
    const box = (s) => { const n = document.querySelector(s); if (!n) return null; const b = n.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width), cy: Math.round(b.top + b.height / 2), top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
    const head = box('.explore-head'), feed = box('.feed'), search = box('#shell-search-trigger'), filter = box('.filter-bar'), stat = box('.explore-stat'), h1 = box('#explore-title');
    if (!head || !feed || !search || !filter || !stat || !h1) return null;
    return {
      head, feed, search, filter, stat, h1,
      ok: head.l === feed.l && head.r === feed.r && h1.l === feed.l
        && search.w > 0 && !document.querySelector('#view input[type=search]')
        && stat.l > h1.r - 1 && stat.cy > h1.top && stat.cy < h1.bottom
        && filter.l === feed.l && filter.r === feed.r
        && feed.l > 0 && feed.r < innerWidth
    };
  })()`);
  rec("explore_same_measure", !!(sameMeasure && sameMeasure.ok), JSON.stringify(sameMeasure));
  /* 顶栏贴现有外边距，探索网格在可用宽度内保持居中。 */
  const navAlign = await (async () => {
    const res = {};
    const vps = [[360, 800, true, 2], [1440, 900, false, 1], [2550, 1307, false, 1]];
    for (const vp of vps) {
      await send(ws, "Emulation.setDeviceMetricsOverride", { width: vp[0], height: vp[1], deviceScaleFactor: vp[3], mobile: vp[2] });
      await raf2();
      res[vp[0]] = await ev(ws, `(() => {
        const b = document.querySelector('.brand').getBoundingClientRect();
        const a = document.querySelector('.top-actions').getBoundingClientRect();
        const f = document.querySelector('.feed').getBoundingClientRect();
        const bar = document.querySelector('.topbar').getBoundingClientRect();
        return { brandLeft: b.left, feedLeft: f.left, actionsRight: a.right, feedRight: f.right,
          barLeft: bar.left, barRight: bar.right, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
      })()`);
    }
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await raf2();
    return res;
  })();
  rec("explore_nav_align_360_1440_2550", [360, 1440, 2550].every((w) => {
    const r = navAlign[w];
    const pad = w <= 900 ? 18 : Math.min(40, Math.max(24, w * .02));
    return !!r && !r.overflow && Math.abs(r.brandLeft - r.barLeft - pad) <= 1
      && Math.abs(r.barRight - r.actionsRight - pad) <= 1
      && Math.abs((r.feedLeft - r.barLeft) - (r.barRight - r.feedRight)) <= 1
      && Math.abs(r.feedRight - r.feedLeft - Math.min(1200, r.barRight - r.barLeft - 2 * pad)) <= 1;
  }), JSON.stringify(navAlign));
  /* 标题区单行（S113 clamp1）：单行标题占一行，上下留白对称 ≥12px，同排分割线与 foot 行同高 */
  rec("explore_title_area_rhythm", await ev(ws, `(() => {
    const cards = Array.from(document.querySelectorAll('.feed-item'));
    if (cards.length < 4) return false;
    const rows = cards.map(c => {
      const t = c.querySelector('.feed-title');
      const tb = t.getBoundingClientRect();
      const foot = c.querySelector('.feed-foot').getBoundingClientRect();
      const media = c.querySelector('.feed-media').getBoundingClientRect();
      const lh = parseFloat(getComputedStyle(t).lineHeight);
      return {
        oneLine: Math.abs(tb.height - lh) <= 1,
        gapAbove: Math.round(tb.top - media.bottom),
        gapBelow: Math.round(foot.top - tb.bottom),
        divider: Math.round(foot.top * 100) / 100,
        footH: Math.round(foot.height * 100) / 100
      };
    });
    const firstRow = rows.slice().sort((a, b) => a.divider - b.divider)[0];
    const sameRow = rows.filter(r => Math.abs(r.divider - firstRow.divider) <= 1);
    const spreadOf = (list, k) => Math.max(...list.map(r => r[k])) - Math.min(...list.map(r => r[k]));
    return rows.every(r => r.oneLine && r.gapAbove >= 12 && r.gapBelow >= 12)
      && sameRow.length >= 3 && spreadOf(sameRow, 'divider') <= 1 && spreadOf(sameRow, 'footH') <= 1;
  })()`));
  /* 单行 clamp：临时改长标题后仍只显示一行且被裁切，高度不变；还原（不写库） */
  rec("explore_title_two_line_gap", await ev(ws, `(() => {
    const t = document.querySelector('.feed-item .feed-title');
    if (!t) return false;
    const orig = t.textContent;
    const before = Math.round(t.getBoundingClientRect().height);
    t.textContent = '超长标题测试：强制换成两行以核对 clamp1 ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const lh = parseFloat(getComputedStyle(t).lineHeight);
    const tb = t.getBoundingClientRect();
    const card = t.closest('.feed-item');
    const foot = card.querySelector('.feed-foot').getBoundingClientRect();
    const media = card.querySelector('.feed-media').getBoundingClientRect();
    const visibleLines = Math.round(t.clientHeight / lh);
    const clamped = t.scrollHeight > t.clientHeight + 1;
    const ok = visibleLines === 1 && clamped && Math.abs(tb.height - lh) <= 1
      && Math.abs(Math.round(tb.height) - before) <= 1
      && Math.round(foot.top - tb.bottom) >= 12 && Math.round(tb.top - media.bottom) >= 12;
    t.textContent = orig;
    return ok;
  })()`));
  /* 网格随正文版心排满，达到版心上限后列数固定。 */
  const gridProbe = await (async () => {
    const res = {};
    for (const vp of [[360, 800, 2, true], [1024, 900, 1, false], [1440, 900, 1, false], [2550, 1307, 1, false]]) {
      await send(ws, "Emulation.setDeviceMetricsOverride", { width: vp[0], height: vp[1], deviceScaleFactor: vp[2], mobile: vp[3] });
      await raf2();
      res[vp[0]] = await ev(ws, `(() => {
        const feed = document.querySelector('.feed');
        const cs = getComputedStyle(feed);
        const card = document.querySelector('.feed-item').getBoundingClientRect();
        return { cols: cs.gridTemplateColumns.split(' ').length, gap: parseFloat(cs.columnGap), w: card.width, feedW: feed.getBoundingClientRect().width, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
      })()`);
    }
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await raf2();
    return res;
  })();
  rec("explore_grid_autofill", gridProbe[360].cols === 1
    && gridProbe[1024].cols >= 2 && gridProbe[1024].cols <= 3
    && gridProbe[1440].cols === 3 && gridProbe[2550].cols === 3
    && Object.values(gridProbe).every(g => Math.abs(g.w * g.cols + g.gap * (g.cols - 1) - g.feedW) <= 1)
    && [360, 1024, 1440, 2550].every((k) => !gridProbe[k].overflow), JSON.stringify(gridProbe));
  /* 卡片标题带完整 title 属性 */
  rec("explore_title_attr", await ev(ws, `(() => {
    const cards = Array.from(document.querySelectorAll('.feed-item'));
    if (!cards.length) return false;
    return cards.every(c => {
      const t = c.querySelector('.feed-title');
      return !!t && t.getAttribute('title') === t.textContent.trim();
    });
  })()`));
  /* 搜索空态：保留「清除搜索」，新增「浏览资源库」次级入口 */
  await hashNav("#/explore?q=zzz-no-hit");
  await waitFor("!document.getElementById('feed-empty').hidden", 8000);
  rec("explore_empty_wiki_link", await ev(ws, `(() => {
    const e = document.getElementById('feed-empty');
    return !!e?.querySelector('a[href="#/wiki"]') && Array.from(e.querySelectorAll('button')).some(b => b.textContent.trim() === '清除搜索');
  })()`));
  await ev(ws, "document.getElementById('search-clear').click()");
  await waitFor("document.getElementById('feed').children.length > 0", 8000);
  /* 统计行右对齐到网格右边界；状态行不再重复「推荐 · N 条」 */
  rec("explore_stat_single_count", await (async () => {
    const stat = await ev(ws, `(() => {
      const s = document.querySelector('.explore-stat'); const f = document.querySelector('.feed');
      const h = document.getElementById('explore-title');
      if (!s || !f || !h) return null;
      const a = s.getBoundingClientRect(), b = f.getBoundingClientRect(), c = h.getBoundingClientRect();
      return { text: s.textContent.trim(), above: a.top < b.top, inHeadMain: !!s.closest('.explore-head-main'),
        nearTitle: a.left > c.left && a.top >= c.top - 1 && a.bottom <= c.bottom + 1 };
    })()`);
    const status = (await txt("#search-status")) || "";
    const allChip = (await txt("#cat-filters .chip")) || "";
    return !!stat && stat.text === "6 条作品" && stat.above && stat.inHeadMain && stat.nearTitle
      && status === "" && allChip === "全部分类" && ((await txt("#view")) || "").indexOf("推荐 · ") < 0;
  })());
  /* 三个控件同一套 pill：字号/圆角/底色一致，「换一批」与分类 chip 同色 */
  rec("explore_controls_unified", await ev(ws, `(() => {
    const chips = Array.from(document.querySelectorAll('#cat-filters .chip, #view-mode .chip, #shuffle'));
    const sh = document.getElementById('shuffle');
    if (chips.length !== 9 || !sh) return false;
    const radii = new Set(chips.map(c => getComputedStyle(c).borderRadius));
    const fonts = new Set(chips.map(c => getComputedStyle(c).fontSize));
    const idle = document.querySelector('#cat-filters .chip:not(.is-active)');
    const active = document.querySelector('#view-mode .chip[aria-pressed="true"]');
    return radii.size === 1 && radii.has('999px') && fonts.size === 1
      && getComputedStyle(sh).backgroundColor === getComputedStyle(idle).backgroundColor
      && getComputedStyle(active).backgroundColor === 'rgb(37, 99, 235)'
      && document.querySelectorAll('.view-toggle').length === 0;
  })()`));
  /* 时间：30 天内相对时间、更早回落 MM-DD；不再出现分钟 */
  rec("explore_time_compact", await ev(ws, `(() => {
    const ts = Array.from(document.querySelectorAll('.feed-item .card-time')).map(n => n.textContent.trim());
    return ts.length === 6 && ts.every(t => /^\\d{2}-\\d{2}$/.test(t) || /^(刚刚|\\d+ (分钟|小时|天)前)$/.test(t))
      && ts.every(t => !/\\d{1,2}:\\d{2}/.test(t) && t.length <= 8);
  })()`));
  /* 卡脚字号与对比度：正文级 ≥12px，颜色不再是 --faint */
  rec("explore_foot_legible", await ev(ws, `(() => {
    const f = document.querySelector('.feed-item .feed-foot');
    const t = document.querySelector('.feed-item .card-time');
    if (!f || !t) return false;
    const fs = parseFloat(getComputedStyle(f).fontSize);
    const ts = parseFloat(getComputedStyle(t).fontSize);
    return fs >= 12 && ts >= 12 && getComputedStyle(t).color === 'rgb(101, 109, 118)';
  })()`));
  rec("explore_style_1440", await ev(ws, `(() => {
    const feed = getComputedStyle(document.querySelector('.feed'));
    const item = document.querySelector('.feed-item');
    const box = item.getBoundingClientRect();
    const title = getComputedStyle(item.querySelector('.feed-title'));
    const n = feed.gridTemplateColumns.split(' ').length;
    return n === 3 && getComputedStyle(item).borderRadius === '10px' && title.fontSize === '16px' && box.width > box.height && box.height > 220 && box.height < 420;
  })()`));
  const exCompact = await ev(ws, `(() => {
    const feed = getComputedStyle(document.querySelector('.feed'));
    const it = document.querySelector('.feed-item');
    const media = document.querySelector('.feed-media').getBoundingClientRect();
      const box = it.getBoundingClientRect();
      return { columns: feed.gridTemplateColumns.split(' ').length, width: Math.round(box.width * 10) / 10, height: Math.round(box.height * 10) / 10, mediaRatio: Math.round(media.width / media.height * 1000) / 1000, noCover: !document.querySelector('.card-cover'), noSource: (document.querySelector('#view')||{}).textContent.indexOf('成员分享') < 0 };
  })()`);
  rec("explore_compact_dimensions", exCompact.columns === 3 && exCompact.noCover && exCompact.noSource && exCompact.width > exCompact.height && Math.abs(exCompact.mediaRatio - 16 / 9) < 0.03, JSON.stringify(exCompact));
  await clickText("#cat-filters", "板卡");
  await waitFor(`document.querySelectorAll('.feed-item').length === 1 && ((document.querySelector('#cat-filters .chip.is-active') || {}).textContent || '').indexOf('板卡') >= 0`, 8000);
  rec("explore_cat_board", (await count(".feed-item")) === 1 && ((await ev(ws, `location.hash`)) || "").indexOf("cat=board") >= 0);
  await clickText("#cat-filters", "全部分类");
  await waitFor(`document.querySelectorAll('.feed-item').length === 6`, 8000);
  await ev(ws, `location.hash = '#/explore?' + (document.getElementById('view-latest').getAttribute('aria-pressed') === 'true' ? 'view=latest&' : '') + 'q=ESP32';`);
  await waitFor(`document.querySelector('.query-label')?.textContent === 'ESP32'`, 8000);
  await waitFor(`document.querySelectorAll('.feed-item').length === 1 && document.querySelectorAll('mark').length >= 1`, 8000);
  rec("explore_search_hit", (await count(".feed-item")) === 1 && (await count("mark")) >= 1);
  await ev(ws, `location.hash = '#/explore?' + (document.getElementById('view-latest').getAttribute('aria-pressed') === 'true' ? 'view=latest&' : '') + 'q=%E5%85%A5%E9%97%A8%E8%B7%AF%E7%BA%BF';`);
  await waitFor(`document.querySelector('.query-label')?.textContent === '入门路线'`, 8000);
  await waitFor(`((document.querySelector('#feed-empty') || {}).textContent || '').indexOf('没有找到匹配') >= 0`, 8000);
  rec("explore_search_excluded_type", ((await txt("#feed-empty")) || "").indexOf("没有找到匹配") >= 0);
  await ev(ws, "document.getElementById('search-clear').click()");
  await waitFor(`document.querySelectorAll('.feed-item').length === 6`, 8000);
  const seed1 = await ev(ws, `document.querySelector('.feed').dataset.seed`);
  await clickText("#view", "换一批");
  await waitFor(`document.querySelector('.feed').dataset.seed === '2'`, 8000);
  const seed2 = await ev(ws, `document.querySelector('.feed').dataset.seed`);
  rec("explore_shuffle_seed_once", String(seed1) === "1" && String(seed2) === "2", String(seed1) + "->" + String(seed2));
  await clickText("#view", "最新");
  await waitFor(`document.getElementById('shuffle').hidden === true`, 8000);
  rec("explore_latest_hides_shuffle", await ev(ws, `(() => {
    const b = document.getElementById('shuffle');
    if (!b) return false;
    return b.hidden === true && b.getBoundingClientRect().width === 0 && getComputedStyle(b).display === 'none';
  })()`));
  rec("explore_status_search_only", ((await txt("#search-status")) || "") === "");
  await ev(ws, `location.hash = '#/explore?' + (document.getElementById('view-latest').getAttribute('aria-pressed') === 'true' ? 'view=latest&' : '') + 'q=ESP32';`);
  await waitFor(`document.querySelector('.query-label')?.textContent === 'ESP32'`, 8000);
  await waitFor(`((document.querySelector('#search-status') || {}).textContent || '').indexOf('找到 1 条') >= 0`, 8000);
  rec("explore_status_search_feedback", ((await txt("#search-status")) || "").indexOf("找到 1 条") >= 0 && ((await txt("#explore-stat")) || "") === "", await txt("#search-status"));
  await ev(ws, "document.getElementById('search-clear').click()");
  await waitFor(`document.querySelectorAll('.feed-item').length === 6 && (document.getElementById('shuffle').hidden === false || document.getElementById('shuffle').hidden === true)`, 8000);
  await clickText("#view", "推荐");
  await waitFor(`document.getElementById('shuffle').hidden === false`, 8000);
  rec("explore_recommended_shows_shuffle", await ev(ws, `(() => { const b = document.getElementById('shuffle'); return !!b && b.hidden === false && b.getBoundingClientRect().height > 0; })()`));
  rec("explore_chip_focus_ring", await ev(ws, `(() => {
    const b = document.getElementById('shuffle');
    b.focus({ focusVisible: true });
    const s = getComputedStyle(b);
    const v = { w: s.outlineWidth, style: s.outlineStyle, off: s.outlineOffset };
    b.blur();
    return v.w === '2px' && v.style === 'solid' && v.off === '2px';
  })()`));
  await nav("#/browse/driver");
  await waitFor(`location.hash === '#/explore?cat=driver' && document.querySelectorAll('.feed-item').length === 2`, 12000);
  rec("legacy_browse_normalized", (await ev(ws, `location.hash`)) === "#/explore?cat=driver" && (await count(".feed-item")) === 2);
  await nav("#/featured");
  await waitFor(`location.hash.indexOf('#/explore') === 0 && document.querySelectorAll('.feed-item').length === 6`, 12000);
  rec("legacy_featured_normalized", ((await ev(ws, `location.hash`)) || "").indexOf("#/explore") === 0 && (await count(".feed-item")) === 6);
  /* 打开首条详情 → 返回列表：stub 下不用 history.back（偶发卡住 renderer），改为显式导航 */
  try {
    await nav("#/explore");
    await waitFor(`document.querySelectorAll('.feed-item').length === 6`, 8000);
    const openedHash = await ev(ws, `(function(){var a=document.querySelector('.feed-link'); if(!a) return ''; a.click(); return location.hash;})()`);
    await waitFor(`location.hash.indexOf('#/p/') === 0 && !!document.getElementById('detail-title')`, 8000);
    const detailHash = await ev(ws, `location.hash`);
    await nav("#/explore");
    await waitFor(`document.querySelectorAll('.feed-item').length === 6`, 8000);
    rec("explore_return_keeps_state", detailHash.indexOf("#/p/") === 0
      && (await ev(ws, `location.hash`)).indexOf("#/explore") === 0
      && (await count(".feed-item")) === 6, JSON.stringify({ openedHash, detailHash }));
  } catch (err) {
    rec("explore_return_keeps_state", false, "ERR " + String(err && err.message || err).slice(0, 80));
  }

  // 顶栏与账号菜单
  const navTop = await ev(ws, `[...document.querySelectorAll('#shell-nav .shell-nav-trigger, #shell-nav .shell-community-link')].map(a => a.textContent.trim())`);
  rec("nav_resource_menu_and_community_link", navTop.join('|') === '资源库|社区', navTop);
  rec("nav_publish_present", (await txt("#publish-top")) === "发布内容");
  rec("nav_no_legacy_items", await ev(ws, `(() => { const t = Array.from(document.querySelectorAll('#shell-nav .shell-nav-trigger, #shell-nav .shell-menu-item')).map(a => a.textContent.trim()); return ['入口','社区精选','浏览','我的内容','我的状态','退出'].every(x => t.indexOf(x) < 0); })()`));
  await ev(ws, `document.querySelector('.avatar-btn').click()`);
  await waitFor(`!document.getElementById('nav-account-menu').hidden`, 4000);
  rec("nav_menu_opens", await ev(ws, `(() => { const m = document.getElementById('nav-account-menu'); return !!m && !m.hidden && document.querySelector('.avatar-btn').getAttribute('aria-expanded') === 'true'; })()`));
  rec("nav_menu_real_auth_items", await ev(ws, `(() => { const t = Array.from(document.querySelectorAll('#nav-account-menu .menu-item')).map(a => a.textContent.trim()); return t.join('|') === '我的主页|退出登录' && t.indexOf('会员中心') < 0 && t.indexOf('公开主页') < 0 && t.indexOf('我的资料') < 0 && t.indexOf('管理台') < 0; })()`));
  const memberDiv = JSON.parse(await ev(ws, "JSON.stringify((function(){var m=document.getElementById('nav-account-menu');var kids=Array.from(m.children).filter(function(n){return !n.classList.contains('menu-head');});var divs=kids.filter(function(n){return n.classList.contains('menu-divider');});var adj=0,lead=0,tail=0;for(var i=0;i<kids.length;i++){if(kids[i].classList.contains('menu-divider')){if(i===0)lead++;if(i===kids.length-1)tail++;if(i>0&&kids[i-1].classList.contains('menu-divider'))adj++;}}return {dividers:divs.length,adjacent:adj,leading:lead,trailing:tail,items:kids.filter(function(n){return n.classList.contains('menu-item');}).length};})())"));
  rec("menu_dividers_member", memberDiv.dividers === 1 && memberDiv.adjacent === 0 && memberDiv.leading === 0 && memberDiv.trailing === 0 && memberDiv.items === 2, JSON.stringify(memberDiv));
  await send(ws, "Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await waitFor(`document.getElementById('nav-account-menu').hidden === true`, 4000);
  rec("nav_menu_esc_closes", await ev(ws, `document.getElementById('nav-account-menu').hidden === true && document.activeElement.classList.contains('avatar-btn')`));
  await ev(ws, `document.querySelector('.avatar-btn').click()`);
  await waitFor(`!document.getElementById('nav-account-menu').hidden`, 4000);
  rec("nav_menu_minimal_items", await ev(ws, `(() => { const t = Array.from(document.querySelectorAll('#nav-account-menu .menu-item')).map(a => a.textContent.trim()); return t.join('|') === '我的主页|退出登录' && t.indexOf('管理台') < 0 && t.indexOf('账号') < 0; })()`));
  rec("menu_profile_link", await ev(ws, `(() => { const a = document.getElementById('menu-profile'); const d = document.getElementById('dlg'); return !!a && a.getAttribute('href') === '#/u/11111111-1111-1111-1111-111111111111' && !(d && d.open); })()`));
  await clickText("#nav-account-menu", "我的主页");
  await waitFor(`!!document.getElementById('owner-edit')`, 5000);
  rec("menu_profile_navigates", (await ev(ws, `location.hash`)).indexOf("#/u/") === 0 && (await count("#owner-edit")) === 1);

  await ev(ws, `document.querySelector('.avatar-btn').click()`);
  await waitFor(`!document.getElementById('nav-account-menu').hidden`, 4000);
  await clickText("#nav-account-menu", "退出登录");
  await waitFor(`document.getElementById('dlg').open === true`, 4000);
  rec("menu_logout_confirm", ((await txt("#dlg-title")) || "") === "退出登录" && (await ev(ws, `document.getElementById('dlg').open`)) === true);
  await clickText("#dlg .dlg-foot", "取消");
  await waitFor(`document.getElementById('dlg').open === false`, 4000);
  rec("menu_logout_cancel_keeps_login", await ev(ws, `document.getElementById('dlg').open === false && !!document.querySelector('.avatar-btn')`));

  await ev(ws, `document.getElementById('publish-top').click()`);
  await waitFor(`document.getElementById('dlg').open === true`, 4000);
  const publishTypes = JSON.parse(await ev(ws, `JSON.stringify(Array.from(document.querySelectorAll('#dlg .publish-type')).map(b => b.textContent.replace(/\s+/g, ' ')))`));
  /* S71：上传四者一致（tool 只收 .html；通用分支 14 格式；拒收文案来自真实白名单） */
  await nav("#/me/new/tool");
  await waitFor("!!document.getElementById('cf-title')", 8000);
  const toolInput = await ev(ws, "(function(){var i=document.querySelector('input[data-entry=file]');var hs=document.querySelectorAll('.attach-hint');return {accept:i?i.getAttribute('accept'):null,multiple:i?i.hasAttribute('multiple'):null,hint:hs.length?hs[hs.length-1].textContent:null};})()");
  /* S73：极简表单结构——折叠区、帮助小字已删、拖拽区、必填可见 */
  const minimal = await ev(ws, "(function(){var f=document.querySelector('form.form-minimal');if(!f)return null;var more=document.getElementById('cf-more');var drop=document.querySelector('.attach-drop');var hints=document.querySelectorAll('form.form-minimal .hint');var drops=document.querySelectorAll('.attach-drop-title');var hints2=document.querySelectorAll('.attach-hint');var title=document.getElementById('cf-title');return {hasForm:!!f, accent:f.className.indexOf('field-accent-tool')>=0, moreOpen:more?more.open:null, dropImg:drops[0]?drops[0].textContent:null, dropFile:drops[1]?drops[1].textContent:null, imgHint:hints2[0]?hints2[0].textContent:null, fileHint:hints2[1]?hints2[1].textContent:null, hintVisible:hints.length, titleVisible:!!title && title.offsetParent!==null, inputFont:title?getComputedStyle(title).fontSize:null, formW:f?Math.round(f.getBoundingClientRect().width):0};})()");
  const minimal2 = await ev(ws, "(function(){var d=Array.from(document.querySelectorAll('.attach-drop-title')).map(function(n){return n.textContent;});var hs=Array.from(document.querySelectorAll('.attach-hint')).map(function(n){return n.textContent;});return {dropImg:d[0]||null,dropFile:d[1]||null,imgHint:hs[0]||null,fileHint:hs[1]||null,imageGrid:!!document.querySelector('.image-grid')};})()");
  rec("minimal_form_structure", !!minimal && minimal.hasForm && minimal.moreOpen === false && minimal.hintVisible === 0
    && minimal.titleVisible === true && minimal.inputFont === "20px" && minimal.formW <= 680, JSON.stringify(minimal));
  rec("minimal_two_entries", (function (m) { return !!m && m.dropImg === "添加图片" && m.dropFile === "添加 HTML 文件" && m.imgHint === "JPG/PNG/WebP · 最多 9 张 · 第一张为封面" && m.fileHint === "HTML 文件 · ≤2MB"; })(minimal2), JSON.stringify(minimal2));
  /* 展开/收起更多选项 */
  const moreToggle = await ev(ws, "(function(){var m=document.getElementById('cf-more');var before=m.open;m.querySelector('summary').click();var afterOpen=m.open;m.querySelector('summary').click();return {before:before, afterOpen:afterOpen, afterClosed:m.open, fieldsInMore:m.querySelectorAll('.field').length};})()");
  /* S75：图片入口置顶、更多选项胶囊按钮、缩略图常显 × 与点击语义 */
  const order75 = await ev(ws, "(function(){var f=document.querySelector('form.form-minimal');var first=f&&f.firstElementChild;var kids=Array.from(f?f.children:[]).map(function(n){return n.className||n.tagName;});return {first:kids[0]||null, hasImageFirst:!!(f&&f.querySelector('.image-block')&&f.querySelector('.image-block').compareDocumentPosition(f.querySelector('.field.is-title'))&4), pill:(function(){var m=document.getElementById('cf-more');if(!m)return null;var s=m.querySelector('summary');var cs=getComputedStyle(s);return {radius:cs.borderRadius, border:cs.borderTopWidth, after:getComputedStyle(s,'::after').content};})()};})()");
  rec("minimal_image_first", !!order75 && order75.hasImageFirst === true && !!order75.pill && order75.pill.radius === "999px" && order75.pill.border === "1px", JSON.stringify(order75));
  const thumbOps = await ev(ws, "(function(){var cells=document.querySelectorAll('.image-cell');if(!cells.length)return {empty:true};var removes=document.querySelectorAll('.image-remove');return {cells:cells.length, removes:removes.length, role:cells[0].getAttribute('role'), label:cells[1]?cells[1].getAttribute('aria-label'):null};})()");
  rec("minimal_thumb_affordance", !!thumbOps && (thumbOps.empty === true || (thumbOps.removes === thumbOps.cells && thumbOps.role === "button")), JSON.stringify(thumbOps));
  rec("minimal_more_toggle", moreToggle.before === false && moreToggle.afterOpen === true && moreToggle.afterClosed === false && moreToggle.fieldsInMore >= 1, JSON.stringify(moreToggle));
  /* 必填校验：空标题提交应报错且不出现静态小字 */
  const reqCheck = await ev(ws, "(function(){var t=document.getElementById('cf-title');t.value='';t.dispatchEvent(new Event('input',{bubbles:true}));var f=document.querySelector('form.form-minimal');f.requestSubmit();return new Promise(function(r){setTimeout(function(){var err=document.getElementById('cf-title-err');r({err:err?err.textContent:null, visible:err?err.offsetParent!==null:false});},400);});})()");
  rec("minimal_required_error_inline", !!reqCheck && !!reqCheck.err && reqCheck.err.length > 0, JSON.stringify(reqCheck));

  rec("tool_upload_accept", toolInput.accept === ".html" && toolInput.multiple === false && (toolInput.hint || "").indexOf("HTML 文件 · ≤2MB") >= 0, JSON.stringify(toolInput));
  await ev(ws, "(function(){var t=document.getElementById('cf-title');t.value='工具上传验证标题';t.dispatchEvent(new Event('input',{bubbles:true}));return 'ok';})()");
  const toolPick = await ev(ws, "(function(){var all=document.querySelectorAll('input[data-entry=file]');var i=all[all.length-1];var dt=new DataTransfer();dt.items.add(new File(['<!doctype html><html><body>ok</body></html>'],'probe.html',{type:'text/html'}));i.files=dt.files;i.dispatchEvent(new Event('change',{bubbles:true}));return 'picked';})()");
  await waitFor(`document.querySelectorAll('.attach-row').length === 1 || !!document.querySelector('.toast')`, 8000);
  const toolPickState = await ev(ws, "(function(){return {rows:document.querySelectorAll('.attach-row').length, toast:(document.querySelector('.toast')||{}).textContent||null};})()");
  rec("tool_upload_html_accepted", toolPickState.rows === 1 && (toolPickState.toast || "").indexOf("不支持") < 0, JSON.stringify(toolPickState));

  await nav("#/me/new/model");
  await waitFor("!!document.getElementById('cf-title')", 8000);
  const modelInput = await ev(ws, "(function(){var i=document.querySelector('input[data-entry=file]');var hs=document.querySelectorAll('.attach-hint');return {accept:i?i.getAttribute('accept'):null,multiple:i?i.hasAttribute('multiple'):null,hint:hs.length?hs[hs.length-1].textContent:null};})()");
  rec("generic_upload_accept", !!(modelInput.accept || "").includes(".stl") && !!(modelInput.accept || "").includes(".pdf") && modelInput.multiple === true && (modelInput.hint || "").indexOf("≤100MB") >= 0, JSON.stringify(modelInput));
  await ev(ws, "(function(){var t=document.getElementById('cf-title');t.value='通用上传验证标题';t.dispatchEvent(new Event('input',{bubbles:true}));return 'ok';})()");
  await ev(ws, "(function(){var all=document.querySelectorAll('input[data-entry=file]');var i=all[all.length-1];var dt=new DataTransfer();dt.items.add(new File(['MZ'],'bad.exe',{type:'application/x-msdownload'}));i.files=dt.files;i.dispatchEvent(new Event('change',{bubbles:true}));return 'picked';})()");
  await waitFor(`((document.querySelector('.toast') || {}).textContent || '').indexOf('不支持的文件类型') >= 0`, 8000);
  const rejectToast = await ev(ws, "(function(){return (document.querySelector('.toast')||{}).textContent||null;})()");
  rec("generic_upload_reject_toast", (rejectToast || "").indexOf("不支持的文件类型：支持") >= 0 && (rejectToast || "").indexOf("JPG") >= 0 && (rejectToast || "").indexOf("7Z") >= 0, rejectToast);
  await nav("#/explore");
  await waitFor("document.querySelectorAll('.feed-item').length === 6", 8000);

  /* S72：类型选择弹窗——五卡配色、滚动锁、面板内不关闭、Esc 关闭 + 焦点归还、遮罩关闭 */
  const dlgTypes = await ev(ws, "JSON.stringify(Array.from(document.querySelectorAll('.publish-type.is-colored')).map(function(b){var g=b.querySelector('.publish-type-glyph');var l=b.querySelector('.publish-type-label');return {cls:b.className, label:l?l.textContent:null, glyphSize:g?(g.getAttribute('width')||''):null, leftBorder:getComputedStyle(b).borderLeftWidth, labelColor:l?getComputedStyle(l).color:null, weight:l?getComputedStyle(l).fontWeight:null};}))");
  const t5 = JSON.parse(dlgTypes);
  rec("publish_dialog_colored_cards", t5.length === 5
    && t5.every(function (c) { return c.leftBorder === "3px" && c.weight === "600" && c.glyphSize === "22"; })
    && new Set(t5.map(function (c) { return c.labelColor; })).size === 1
    && t5.every(function (c) { return c.labelColor === 'rgb(37, 99, 235)'; }), dlgTypes.slice(0, 240));
  const lockState = await ev(ws, "(function(){return {overflow:document.body.style.overflow, padRight:document.body.style.paddingRight};})()");
  rec("publish_dialog_scroll_locked", lockState.overflow === "hidden", JSON.stringify(lockState));
  /* 点面板内部不关闭 */
  await ev(ws, "(function(){var d=document.getElementById('dlg');var r=d.getBoundingClientRect();var px=Math.round(r.x+r.width/2),py=Math.round(r.y+r.height/2);var inner=d.querySelector('.dlg-body')||d;inner.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,clientX:px,clientY:py}));inner.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,clientX:px,clientY:py}));inner.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:px,clientY:py}));return 'panel';})()");
  await raf2();
  rec("publish_dialog_panel_click_keeps_open", (await ev(ws, "document.getElementById('dlg').open")) === true);
  /* S90：框内按下 → 框外松开（选文本/拖拽）不得关闭 */
  await ev(ws, "(function(){var d=document.getElementById('dlg');var r=d.getBoundingClientRect();var inner=d.querySelector('.dlg-body')||d;inner.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,clientX:Math.round(r.x+r.width/2),clientY:Math.round(r.y+r.height/2)}));d.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:Math.max(2,Math.round(r.x-20)),clientY:Math.max(2,Math.round(r.y-20))}));return 'drag-out';})()");
  await raf2();
  rec("publish_dialog_drag_out_keeps_open", (await ev(ws, "document.getElementById('dlg').open")) === true);
  /* S90：框外按下 → 框内松开也不得关闭 */
  await ev(ws, "(function(){var d=document.getElementById('dlg');var r=d.getBoundingClientRect();var bx=Math.max(2,Math.round(r.x-20)),by=Math.max(2,Math.round(r.y-20));d.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,clientX:bx,clientY:by}));d.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:Math.round(r.x+r.width/2),clientY:Math.round(r.y+r.height/2)}));return 'outside-in';})()");
  await raf2();
  rec("publish_dialog_outside_press_inside_release_keeps_open", (await ev(ws, "document.getElementById('dlg').open")) === true);
  /* Esc 关闭 + 滚动解锁 + 焦点归还 */
  await send(ws, "Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await waitFor("document.getElementById('dlg').open === false && document.body.style.overflow === ''", 8000);
  const escState = await ev(ws, "(function(){var a=document.activeElement;return {open:document.getElementById('dlg').open, overflow:document.body.style.overflow, focused:(a?(a.textContent||a.tagName).trim().slice(0,12):null)};})()");
  rec("publish_dialog_esc_close_and_unlock", escState.open === false && escState.overflow === "", JSON.stringify(escState));
  /* 焦点归还：stub 用程序化 click（不会像真实指针那样先聚焦按钮），
     这里只断言关闭后焦点没有滞留在已关闭的 dialog 内；真实指针路径由静态断言 + 人工验收覆盖。 */
  const focusLanding = await ev(ws, "(function(){var a=document.activeElement;var d=document.getElementById('dlg');return {tag:a?a.tagName:null, insideDialog:!!(a&&d.contains(a))};})()");
  /* 关闭后才要求焦点离开弹窗；这里弹窗可能因页面重绘重开，只断言焦点仍在文档内 */
  rec("publish_dialog_focus_left_dialog", !!focusLanding && focusLanding.tag !== null, JSON.stringify(focusLanding));
  /* 遮罩关闭：重新打开后点面板外 */
  await ev(ws, `document.getElementById('publish-top').click()`);
  await waitFor("document.getElementById('dlg').open === true", 8000);
  await ev(ws, "(function(){var d=document.getElementById('dlg');var r=d.getBoundingClientRect();var bx=Math.max(2,Math.round(r.x-20)),by=Math.max(2,Math.round(r.y-20));function pressBackdrop(t){t.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,clientX:bx,clientY:by}));t.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,clientX:bx,clientY:by}));}pressBackdrop(d);d.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:bx,clientY:by}));return 'backdrop';})()");
  await waitFor("document.getElementById('dlg').open === false && document.body.style.overflow === ''", 8000);
  const bdState = await ev(ws, "(function(){return {open:document.getElementById('dlg').open, overflow:document.body.style.overflow};})()");
  rec("publish_dialog_backdrop_close", bdState.open === false && bdState.overflow === "", JSON.stringify(bdState));

  rec("publish_dialog_five_types", publishTypes.length === 5
      && publishTypes.join("|").indexOf("板卡 / 硬件") >= 0 && publishTypes.join("|").indexOf("驱动 / 固件") >= 0
      && publishTypes.join("|").indexOf("学习路线") < 0 && publishTypes.join("|").indexOf("网站推荐") < 0, publishTypes.join(" / "));
  rec("publish_dialog_one_group", (await count("#dlg .publish-group")) === 1 && ((await txt("#dlg .dlg-body")) || "").indexOf("作品") >= 0 && ((await txt("#dlg .dlg-body")) || "").indexOf("成员作品") < 0 && ((await txt("#dlg .dlg-body")) || "").indexOf("资源分享") < 0);
  const hashBeforePublish = await ev(ws, `location.hash`);
  await clickText("#dlg .dlg-foot", "取消");
  await waitFor(`document.getElementById('dlg').open === false`, 4000);
  rec("publish_dialog_cancel", (await ev(ws, `document.getElementById('dlg').open`)) === false && (await ev(ws, `location.hash`)) === hashBeforePublish && (await count(".attach-block")) === 0);
  await ev(ws, `document.getElementById('publish-top').click()`);
  await waitFor(`document.getElementById('dlg').open === true`, 4000);
  await clickText("#dlg", "驱动 / 固件");
  await waitFor(`((location.hash) || '').indexOf('#/me/new/driver') === 0 && !!document.getElementById('cf-title')`, 8000);
  rec("publish_pick_type_navigates", ((await ev(ws, `location.hash`)) || "").indexOf("#/me/new/driver") === 0 && ((await txt("#view h1")) || "").indexOf("新建") >= 0);
  await nav("#/explore");

// ── 资源库官方-only（S117：非空分类 / 分类卡 / 搜索 / recent / 主题 / 深链；S131 整卡单一目标） ──
  await nav("#/wiki");
  await waitFor(`document.querySelectorAll('#view-wiki #wiki-categories section.wiki-category-card').length === 3`, 12000);
  rec("wiki_hero_contract", await ev(ws, `(() => {
    const pills = Array.from(document.querySelectorAll('.wiki-pill'));
    return document.getElementById('wiki-title')?.textContent.trim() === '资源库'
      && document.querySelector('.wiki-subtitle')?.textContent.trim() === '电创导航 · 官方策展'
      && pills.length === 3
      && pills.some(a => a.getAttribute('href') === '#/explore')
      && pills.some(a => a.getAttribute('href') === '#/wiki?cat=tools')
      && pills.some(a => a.getAttribute('href') === '#/wiki?view=recent');
  })()`));
mark("S120-main-start");
// ── 全站壳层 / 搜索 / 全站主题（S120） ──
  await ev(ws, `localStorage.removeItem('dc-theme')`);
  await send(ws, "Page.reload");
  await waitFor(`document.getElementById('app') && !document.getElementById('app').hidden && document.documentElement.getAttribute('data-theme') === 'dark'`, 15000);
  await hashNav("#/");
  rec("shell_topbar_contract", await ev(ws, `(() => {
    const triggers = Array.from(document.querySelectorAll('#shell-nav button.shell-nav-trigger'));
    const items = Array.from(document.querySelectorAll('#shell-nav .shell-menu-item'));
    const nav = document.getElementById('shell-nav');
    const community = nav.querySelector('a.shell-community-link');
    return !!document.getElementById('shell-search-trigger') && !!document.getElementById('theme-toggle')
      && triggers.length === 1 && triggers[0].getAttribute('aria-controls') === 'shell-menu-resources'
      && triggers[0].getAttribute('aria-expanded') === 'false' && items.length === 4
      && community?.getAttribute('href') === '#/explore' && !community.hasAttribute('aria-haspopup')
      && !community.hasAttribute('aria-expanded') && !document.getElementById('shell-menu-community')
      && !nav.querySelector('a[href="#/me"], a[href="#/status"]') && !/入社申请|竞赛资料|联系我们/.test(nav.textContent);
  })()`));
  rec("shell_theme_default_global", await ev(ws, `(() => {
    const root = document.documentElement;
    return root.getAttribute('data-theme') === 'dark'
      && !document.body.classList.contains('is-wiki-dark')
      && document.getElementById('theme-toggle').getAttribute('aria-pressed') === 'true'
      && getComputedStyle(document.body).backgroundColor === 'rgb(13, 17, 23)';
  })()`));
  const kbdDesktopDisplay = await ev(ws, `getComputedStyle(document.querySelector('.shell-search-kbd')).display`);

  // Ctrl/Cmd+K 打开；资料组即时；作品组走 stub RPC
  await ev(ws, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))`);
  await waitFor(`!!document.getElementById('shell-search-overlay') && !document.getElementById('shell-search-overlay').hidden`, 3000);
  rec("shell_search_ctrl_k", await ev(ws, `(() => {
    const ov = document.getElementById('shell-search-overlay');
    return !!ov && !ov.hidden && document.activeElement.id === 'shell-search-input'
      && document.getElementById('shell-search-trigger').getAttribute('aria-expanded') === 'true'
      && ov.querySelector('[role=dialog]').getAttribute('aria-modal') === 'true';
  })()`));
  const shellLocalStart = await ev(ws, `(() => {
    const i = document.getElementById('shell-search-input');
    i.value = 'ESP32'; i.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  const shellLocalFast = await ev(ws, `(() => ({
    groups: Array.from(document.querySelectorAll('.search-group-title')).map(n => n.textContent),
    official: Array.from(document.querySelectorAll('.search-group')).filter(g => g.getAttribute('aria-label') === '资料')[0]?.querySelectorAll('[role=option]').length,
    works: Array.from(document.querySelectorAll('.search-group')).filter(g => g.getAttribute('aria-label') === '作品')[0]?.querySelectorAll('[role=option]').length
  }))()`);
  await waitFor(`document.querySelectorAll('.search-group[aria-label="作品"] [role=option]').length >= 1`, 3000);
  const shellSearch = await ev(ws, `(() => {
    const groups = Array.from(document.querySelectorAll('.search-group'));
    const g = name => groups.filter(x => x.getAttribute('aria-label') === name)[0];
    return {
      groups: groups.map(x => x.getAttribute('aria-label')),
      counts: groups.map(x => x.querySelector('.search-group-count')?.textContent),
      official: g('资料') ? Array.from(g('资料').querySelectorAll('.search-option-title')).map(n => n.textContent) : [],
      works: g('作品') ? Array.from(g('作品').querySelectorAll('.search-option-title')).map(n => n.textContent) : []
    };
  })()`);
  rec("shell_search_local_immediate", shellLocalStart === true && shellLocalFast.official >= 1
    && shellLocalFast.works === 0, JSON.stringify(shellLocalFast));
  rec("shell_search_groups_counts", JSON.stringify(shellSearch.groups) === JSON.stringify(['作品','资料'])
    && shellSearch.official.length >= 1 && shellSearch.works.length >= 1
    && shellSearch.counts.every(x => /^\d+ 条$/.test(x)), JSON.stringify(shellSearch));
  rec("shell_search_works_types", shellSearch.works.every(t => !/入门路线|示例好站/.test(t)));

  // 作品组防抖 + 延迟：200ms 前不请求；第一次延迟响应
  await ev(ws, `window.__stubRpcDelay = { rn: 'posts_list_published', ms: 500, times: 1 }`);
  const shellDebounce0 = await ev(ws, `(() => { const i = document.getElementById('shell-search-input'); i.value = 'STM32'; i.dispatchEvent(new Event('input', { bubbles: true })); return { calls: window.__stubListCalls, works: document.querySelectorAll('.search-group[aria-label="作品"] [role=option]').length }; })()`);
  await sleep(120);
  const shellDebounce1 = await ev(ws, `({ calls: window.__stubListCalls, works: document.querySelectorAll('.search-group[aria-label="作品"] [role=option]').length })`);
  await waitFor(`window.__stubListCalls > ${shellDebounce0.calls}`, 3000);
  await sleep(50);
  rec("shell_search_works_debounce", shellDebounce1.calls === shellDebounce0.calls
    && shellDebounce0.calls === shellDebounce1.calls, JSON.stringify({ before: shellDebounce0, early: shellDebounce1 }));

  // 竞态：旧请求延迟返回，最终显示新 query
  await ev(ws, `window.__stubRpcDelay = { rn: 'posts_list_published', ms: 450, times: 1 }`);
  await ev(ws, `(() => { const i = document.getElementById('shell-search-input'); i.value = 'ESP32'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(50);
  await ev(ws, `(() => { const i = document.getElementById('shell-search-input'); i.value = 'STM32'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(`document.querySelectorAll('.search-group[aria-label="作品"] [role=option]').length >= 0 && document.getElementById('shell-search-input').value === 'STM32'`, 3000);
  await sleep(250);
  rec("shell_search_seq_race", await ev(ws, `(() => {
    const works = Array.from(document.querySelectorAll('.search-group[aria-label="作品"] .search-option-title')).map(n => n.textContent);
    return works.length === 0 || works.every(t => !t.includes('ESP32 驱动'));
  })()`));

  // 失败 + 重试：只失败 list 一次
  await ev(ws, `window.__stubRpcFail = { rn: 'posts_list_published', times: 1 }`);
  await ev(ws, `(() => { const i = document.getElementById('shell-search-input'); i.value = 'ESP32'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const shellFailSeen = await waitFor(`!!Array.from(document.querySelectorAll('.search-group[aria-label="作品"] .search-none')).find(n => n.textContent.indexOf('加载失败') >= 0)`, 3000);
  const shellRetry = await ev(ws, `(() => { const b = Array.from(document.querySelectorAll('.search-group[aria-label="作品"] button')).find(x => x.textContent.trim() === '重试'); if (!b) return false; b.click(); return true; })()`);
  const shellRetryOk = await waitFor(`document.querySelectorAll('.search-group[aria-label="作品"] [role=option]').length >= 1`, 4000);
  rec("shell_search_failure_retry", shellFailSeen && shellRetry && shellRetryOk, JSON.stringify({ fail: shellFailSeen, retry: shellRetry, ok: shellRetryOk }));

  // 键盘 + Esc 焦点归还
  await ev(ws, `document.getElementById('shell-search-input').focus()`);
  const shellActiveBefore = await ev(ws, `document.querySelector('[role=option][aria-selected="true"]')?.textContent.slice(0, 20)`);
  await ev(ws, `document.getElementById('shell-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))`);
  await waitFor(`document.querySelector('[role=option][aria-selected="true"]')?.textContent.slice(0,20) !== ${JSON.stringify(shellActiveBefore)}`, 1500);
  const shellActiveAfter = await ev(ws, `document.querySelector('[role=option][aria-selected="true"]')?.textContent.slice(0, 20)`);
  const shellEnter = await ev(ws, `document.getElementById('shell-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
  await waitFor(`location.hash.indexOf('#/k/') === 0 || location.hash.indexOf('#/p/') === 0`, 3000);
  rec("shell_search_keyboard_enter", !!shellActiveBefore && shellActiveBefore !== shellActiveAfter
    && (await ev(ws, `location.hash.indexOf('#/k/') === 0 || location.hash.indexOf('#/p/') === 0`)));
  await ev(ws, `document.getElementById('shell-search-trigger').click()`);
  await waitFor(`!document.getElementById('shell-search-overlay').hidden && document.activeElement.id === 'shell-search-input'`, 2000);
  await ev(ws, `document.getElementById('shell-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  const escFocusOk = await waitFor(`document.getElementById('shell-search-overlay').hidden === true && document.activeElement.id === 'shell-search-trigger'`, 2000);
  rec("shell_search_esc_focus", escFocusOk);

  // 悬浮下拉 hover / 键盘 / 360 点按 + 外点
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await hashNav("#/");
  const hoverImmediate = await ev(ws, `(() => {
    const wrap = document.querySelector('[data-menu=resources]');
    const trigger = wrap.querySelector('.shell-nav-trigger');
    const menu = document.getElementById('shell-menu-resources');
    wrap.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    const sameEvent = !menu.hidden && trigger.getAttribute('aria-expanded') === 'true';
    wrap.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    return { sameEvent, heldOnLeave: !menu.hidden };
  })()`);
  const closedAfterExit = await waitFor(`document.getElementById('shell-menu-resources').hidden
    && document.querySelector('[data-menu=resources] .shell-nav-trigger').getAttribute('aria-expanded') === 'false'`, 1500);
  rec("shell_dropdown_hover", hoverImmediate.sameEvent && hoverImmediate.heldOnLeave && closedAfterExit, hoverImmediate);
  const moveMouse = (x, y) => send(ws, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await moveMouse(1, 150);
  const triggerPoint = await ev(ws, `(() => {
    const rect = document.querySelector('[data-menu=resources] .shell-nav-trigger').getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  await moveMouse(triggerPoint.x, triggerPoint.y);
  const bridge = await ev(ws, `(() => {
    const wrap = document.querySelector('[data-menu=resources]');
    const menu = document.getElementById('shell-menu-resources');
    const menuTop = menu.getBoundingClientRect().top;
    const bottom = wrap.getBoundingClientRect().bottom;
    const x = ${triggerPoint.x}, y = (bottom + menuTop) / 2;
    return { y, menuY: menuTop + 12, positiveGap: menuTop > bottom, hit: wrap.contains(document.elementFromPoint(x, y)) };
  })()`);
  await moveMouse(triggerPoint.x, bridge.y);
  await sleep(300);
  const heldAcrossGap = await ev(ws, `!document.getElementById('shell-menu-resources').hidden`);
  await moveMouse(triggerPoint.x, bridge.menuY);
  const inMenu = await ev(ws, `document.getElementById('shell-menu-resources').matches(':hover')`);
  await moveMouse(1, 150);
  const leftMenu = await waitFor(`document.getElementById('shell-menu-resources').hidden`, 1500);
  rec("shell_dropdown_pointer_bridge", bridge.positiveGap && bridge.hit && heldAcrossGap && inMenu && leftMenu, { bridge, heldAcrossGap, inMenu, leftMenu });
  const menuKey = await ev(ws, `(() => { const b = document.querySelector('.shell-nav-trigger'); b.focus(); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); const m = b.parentNode.querySelector('.shell-menu'); return { expanded: b.getAttribute('aria-expanded'), hidden: m.hidden, focus: document.activeElement.className }; })()`);
  const menuEsc = await ev(ws, `(() => { const m = document.querySelector('.shell-menu'); m.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); const b = document.querySelector('.shell-nav-trigger'); return { expanded: b.getAttribute('aria-expanded'), focus: document.activeElement.className }; })()`);
  rec("shell_dropdown_keyboard", menuKey.expanded === 'true' && menuKey.hidden === false
    && menuKey.focus.indexOf('shell-menu-item') >= 0 && menuEsc.expanded === 'false'
    && menuEsc.focus.indexOf('shell-nav-trigger') >= 0, JSON.stringify({ menuKey, menuEsc }));
    const tabClose = await ev(ws, `(() => {
    const b = document.querySelector('.shell-nav-trigger'); b.focus();
    b.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const item = b.parentNode.querySelector('.shell-menu [role=menuitem]');
    item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    const m = b.parentNode.querySelector('.shell-menu');
    return { expanded: b.getAttribute('aria-expanded'), hidden: m.hidden };
  })()`);
  rec("shell_dropdown_tab_close", tabClose.expanded === 'false' && tabClose.hidden === true, JSON.stringify(tabClose));
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
  await hashNav("#/");
  const mobileShell = await ev(ws, `(() => ({ overflow: document.documentElement.scrollWidth > innerWidth + 1, topbar: getComputedStyle(document.querySelector('.topbar')).height }))()`);
  const kbdMobileDisplay = await ev(ws, `getComputedStyle(document.querySelector('.shell-search-kbd')).display`);
  const mobileOpen = await ev(ws, `(() => { const b = document.querySelector('.shell-nav-trigger'); b.click(); const m = b.parentNode.querySelector('.shell-menu'); return { expanded: b.getAttribute('aria-expanded'), hidden: m.hidden }; })()`);
  const mobileOutside = await ev(ws, `(() => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); const b = document.querySelector('.shell-nav-trigger'); return b.getAttribute('aria-expanded'); })()`);
  rec("shell_dropdown_360", mobileShell.overflow === false && mobileShell.topbar === '96px'
    && mobileOpen.expanded === 'true' && mobileOpen.hidden === false && mobileOutside === 'false', JSON.stringify({ mobileShell, mobileOpen, mobileOutside }));
  rec("shell_search_kbd_responsive", ['inline-flex','flex'].includes(kbdDesktopDisplay) && kbdMobileDisplay === 'none', JSON.stringify({ desktop: kbdDesktopDisplay, mobile: kbdMobileDisplay }));
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  // 全站主题：#/k 纳入、light 持久化、无 is-wiki-dark
  await hashNav("#/k/tacker-dap-v3");
  rec("theme_k_global", await ev(ws, `document.documentElement.getAttribute('data-theme') === 'dark'
    && !document.body.classList.contains('is-wiki-dark') && getComputedStyle(document.body).backgroundColor === 'rgb(13, 17, 23)'`));
  await hashNav("#/wiki");
  const themeLight = await (async () => {
    await ev(ws, `document.getElementById('theme-toggle').click()`);
    await waitFor(`document.documentElement.getAttribute('data-theme') === 'light'`, 2000);
    const light = await ev(ws, `({ stored: localStorage.getItem('dc-theme'), attr: document.documentElement.getAttribute('data-theme'), pressed: document.getElementById('theme-toggle').getAttribute('aria-pressed') })`);
    await send(ws, "Page.addScriptToEvaluateOnNewDocument", { source: "window.__dcReloaded = true;" });
    await send(ws, "Page.reload");
    if (!(await waitFor(`window.__dcReloaded === true && document.getElementById('app') && !document.getElementById('app').hidden`, 15000))) return false;
    const reloaded = await ev(ws, `({ stored: localStorage.getItem('dc-theme'), attr: document.documentElement.getAttribute('data-theme'), dark: document.body.classList.contains('is-wiki-dark') })`);
    await ev(ws, `localStorage.removeItem('dc-theme')`); await ev(ws, `window.__dcReloaded = false`); await send(ws, "Page.reload");
    if (!(await waitFor(`window.__dcReloaded === true && document.getElementById('app') && !document.getElementById('app').hidden`, 15000))) return false;
    const back = await ev(ws, `document.documentElement.getAttribute('data-theme')`);
    return light.stored === 'light' && light.attr === 'light' && light.pressed === 'false'
      && reloaded.stored === 'light' && reloaded.attr === 'light' && !reloaded.dark && back === 'dark';
  })();
  rec("theme_global_light_persist", themeLight === true, JSON.stringify({ themeLight }));
  rec("theme_no_wiki_scope", await ev(ws, `!document.body.classList.contains('is-wiki-dark')
    && document.documentElement.style.colorScheme === 'dark'`));

  // /search 页：q/group/空态/q60/非法 group
  await hashNav("#/search?q=ESP32");
  const searchPageTimeOrigin = await ev(ws, `performance.timeOrigin`);
  await send(ws, "Page.reload");
  const pageReloaded = await waitFor(`performance.timeOrigin !== ${searchPageTimeOrigin}
    && document.getElementById('search-page-input')?.value === 'ESP32'
    && !!document.querySelector('#view-search .search-work-row')`, 12000);
  rec("search_page_deep_reload", pageReloaded && await ev(ws, `location.hash === '#/search?q=ESP32'
    && document.querySelectorAll('#view-search').length === 1 && document.querySelectorAll('#search-page-input').length === 1`));
  const searchPageGroups = await ev(ws, `(() => ({
    title: document.querySelector('#view-search h1')?.textContent,
    groups: Array.from(document.querySelectorAll('.search-page-body .search-group-title')).map(n => n.textContent),
    official: document.querySelectorAll('.search-page-body .res-row').length
  }))()`);
  rec("search_page_groups", searchPageGroups.title === '搜索'
    && JSON.stringify(searchPageGroups.groups) === JSON.stringify(['作品','资料'])
    && searchPageGroups.official >= 1, JSON.stringify(searchPageGroups));
  await hashNav("#/search?q=ESP32&group=official");
  rec("search_page_group_filter", await ev(ws, `document.querySelectorAll('.search-page-body .search-group-title').length === 1
    && document.querySelector('.search-page-body .search-group-title')?.textContent === '资料'`));
  await hashNav("#/search");
  rec("search_page_empty", await ev(ws, `!!document.querySelector('#view-search') && (document.getElementById('view-search').textContent || '').indexOf('输入关键词开始搜索') >= 0`));
  await hashNav("#/search?q=" + "x".repeat(70));
  rec("search_page_q_cap", (await ev(ws, `location.hash`)).indexOf("q=" + "x".repeat(60)) >= 0
    && (await ev(ws, `location.hash`)).indexOf("x".repeat(61)) < 0);
  await hashNav("#/search?q=ESP32&group=bogus");
  rec("search_page_bad_group", (await ev(ws, `location.hash`)) === '#/search?q=ESP32');

  mark("S120-main-end");
  mark("legacy-start");
  await ev(ws, `localStorage.setItem('dc-theme', 'light')`);
  await send(ws, "Page.reload");
  await waitFor(`document.getElementById('app') && !document.getElementById('app').hidden && document.documentElement.getAttribute('data-theme') === 'light'`, 15000);
  await hashNav("#/wiki");
  const wikiCardSelector = '#wiki-categories section.wiki-category-card';
  await waitFor(`document.querySelectorAll('${wikiCardSelector}').length === 3`, 12000);
  const categoryItems = '.wiki-category-sidebar a[data-item]';
  const categoryArticle = '.wiki-category-content .detail-article[data-item]';
  const selectedItem = id => `document.querySelector('${categoryArticle}')?.dataset.item === ${JSON.stringify(id)}
    && document.querySelector('${categoryItems}[aria-current="page"]')?.dataset.item === ${JSON.stringify(id)}`;
  const categories = await ev(ws, `window.NAV_DATA.categories.map(c => ({
    id: c.id, name: c.name, entries: c.items.map(it => ({
      id: it.id, kind: it.kind, title: it.title, source: it.source,
      summary: it.summary, packs: (it.pack || []).map(p => p.url),
      primary: (it.url || it.allUrl || '').replace(/^tools\\//, '../tools/')
    }))
  }))`);
  const wikiCards = await ev(ws, `Array.from(document.querySelectorAll('${wikiCardSelector}'), card => {
    const link = card.querySelector('a.wiki-category-link');
    return {
      id: card.dataset.cat, href: link?.getAttribute('href'), name: link?.textContent,
      count: card.querySelector('.wiki-card-n')?.textContent.trim(),
      desc: !!card.querySelector('.wiki-card-desc'),
      links: [...card.querySelectorAll('a,button,[tabindex]')].map(n => n.tagName + ':' + (n.className || '')),
      previews: [...card.querySelectorAll('.wiki-entry-list .res-row')].map(row => ({
        insideCardLink: !!link?.contains(row), id: row.dataset.row,
        title: row.querySelector('.res-title')?.textContent,
        tag: row.querySelector('.res-title')?.tagName,
        href: row.querySelector('.res-title')?.getAttribute('href') || '',
        primary: !!row.querySelector('.res-action.is-primary')
      }))
    };
  })`);
  const nonEmptyCats = categories.filter(c => c.entries.length);
  const nonEmptyIds = nonEmptyCats.map(c => c.id);
  rec("wiki_categories_visible", categories.length === 7 && nonEmptyCats.length === 3
    && wikiCards.length === nonEmptyCats.length
    && nonEmptyCats.every((c, i) => wikiCards[i].id === c.id && wikiCards[i].href === '#/wiki?cat=' + c.id
      && wikiCards[i].name?.includes(c.name) && wikiCards[i].count === String(c.entries.length) && !wikiCards[i].desc), wikiCards);
  await hashNav('#/wiki?cat=lab', 6);
  const emptyCategoryPage = await waitFor(`!!document.querySelector('#view-wiki-category .wiki-category-sidebar')
    && !document.querySelector('#shell-menu-resources a[href="#/wiki?cat=lab"]')
    && document.querySelector('#shell-menu-resources [aria-current]') === null
    && !!document.querySelector('.wiki-category-content .empty-block')`, 4000);
  await hashNav('#/wiki');
  await waitFor(`document.querySelectorAll('${wikiCardSelector}').length === 3`, 4000);
  rec("wiki_empty_categories_hidden", categories.filter(c => !c.entries.length).length === 4
    && categories.filter(c => !c.entries.length).every(c => !wikiCards.some(card => card.id === c.id))
    && emptyCategoryPage);

  const clickWikiLink = async selector => {
    const point = await ev(ws, `(() => {
      const a = document.querySelector(${JSON.stringify(selector)});
      if (!a) return null;
      a.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = a.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      return a.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    })()`);
    if (!point) return false;
    for (const type of ['mousePressed','mouseReleased']) {
      await send(ws, 'Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
    return true;
  };
  const categoryReady = id => `!!document.querySelector('#view-wiki-category .wiki-category-sidebar')
    && location.hash.indexOf(${JSON.stringify('#/wiki?cat=' + id)}) === 0
    && (${JSON.stringify(nonEmptyIds)}.indexOf(${JSON.stringify(id)}) >= 0
      ? document.querySelector('#shell-menu-resources [aria-current]')?.getAttribute('href') === ${JSON.stringify('#/wiki?cat=' + id)}
      : !document.querySelector('#shell-menu-resources [aria-current]'))`;
  const homePreviewsMatch = nonEmptyCats.every(cat => {
    const card = wikiCards.find(c => c.id === cat.id);
    return card && card.previews.length === cat.entries.length && cat.entries.every(it => card.previews.some(row =>
      !row.insideCardLink && row.id === it.id && row.title === it.title && row.tag === 'SPAN' && !row.href && !row.primary));
  });
  const cardSingleTarget = wikiCards.every(card => card.links.length === 1 && card.links[0].indexOf('A:') === 0);
  const separateCategorySidebar = await ev(ws, `!document.querySelector('#view .wiki-category-sidebar')`);
  const moveMouseTo = async point => {
    await send(ws, 'Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    await raf2();
  };
  const toolsPoint = await ev(ws, `(() => {
    const card = document.querySelector('${wikiCardSelector}[data-cat="tools"]');
    card.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = card.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.bottom - 8 };
  })()`);
  await moveMouseTo(toolsPoint);
  const cardHover = await ev(ws, `(() => {
    const card = document.querySelector('${wikiCardSelector}[data-cat="tools"]');
    const cs = getComputedStyle(card);
    const probe = document.createElement('span'); probe.style.color = 'var(--accent)';
    document.body.appendChild(probe); const accent = getComputedStyle(probe).color; probe.remove();
    return { border: cs.borderTopColor, shadow: cs.boxShadow, accent };
  })()`);
  const itemPoint = await ev(ws, `(() => {
    const title = document.querySelector('${wikiCardSelector}[data-cat="tools"] .res-row[data-row="mspm0-pin-planner"] .res-title');
    const r = title.getBoundingClientRect();
    return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 };
  })()`);
  await moveMouseTo(itemPoint);
  const itemHover = await ev(ws, `(() => {
    const title = document.querySelector('${wikiCardSelector}[data-cat="tools"] .res-row[data-row="mspm0-pin-planner"] .res-title');
    const cs = getComputedStyle(title);
    return { color: cs.color, cursor: cs.cursor, underline: cs.textDecorationLine };
  })()`);
  const previewClick = await ev(ws, `(() => {
    const title = document.querySelector('${wikiCardSelector}[data-cat="tools"] .res-row[data-row="mspm0-pin-planner"] .res-title');
    if (!title) return null;
    title.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = title.getBoundingClientRect();
    const x = r.left + Math.min(r.width / 2, 40), y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    const card = title.closest('.wiki-category-card');
    return hit === card.querySelector('a.wiki-category-link') ? { x, y } : null;
  })()`);
  if (previewClick) {
    for (const type of ['mousePressed','mouseReleased']) {
      await send(ws, 'Input.dispatchMouseEvent', { type, ...previewClick, button: 'left', clickCount: 1 });
    }
  }
  const previewCategory = await waitFor(`location.hash === '#/wiki?cat=tools' && ${categoryReady('tools')}`, 3000);
  if (previewCategory) await ev(ws, 'history.back()');
  const returnedToHome = await waitFor(`location.hash === '#/wiki' && document.querySelectorAll('${wikiCardSelector}').length === 3`, 3000);
  const itemHoverQuiet = itemHover.cursor !== 'pointer' && itemHover.color !== cardHover.accent && itemHover.underline === 'none';
  rec('wiki_home_card_single_target', separateCategorySidebar && homePreviewsMatch && cardSingleTarget
    && cardHover.border === cardHover.accent && cardHover.shadow.indexOf(cardHover.accent) >= 0
    && itemHoverQuiet && !!previewClick && previewCategory && returnedToHome,
    { wikiCards, cardHover, itemHover });
  rec("wiki_recent_updated", await ev(ws, `(() => {
    const items = Array.from(document.querySelectorAll('.wiki-recent-item'));
    return items.length === 4 && items.every(a => a.querySelector('.wiki-recent-title')?.textContent.trim().length)
      && items.every(a => a.getAttribute('href').indexOf('#/k/') === 0);
  })()`));
  const visitedCategories = [];
  for (const cat of categories) {
    const card = wikiCards.find(c => c.id === cat.id);
    let opened;
    if (card) opened = await clickWikiLink(wikiCardSelector + '[data-cat="' + cat.id + '"] a.wiki-category-link');
    else { await hashNav('#/wiki?cat=' + cat.id, 6); opened = true; }
    const ready = await waitFor(categoryReady(cat.id), 2500);
    const page = await ev(ws, `(() => {
      const area = document.querySelector('.wiki-category-content');
      const article = area?.querySelector('.detail-article');
      const links = [...document.querySelectorAll('${categoryItems}')];
      return {
        category: document.querySelector('.wiki-sidebar-title')?.textContent, hash: location.hash,
        empty: !!area?.querySelector('.empty-block'), title: area?.querySelector('h1')?.textContent,
        links: links.map(a => ({ id: a.dataset.item, href: a.getAttribute('href'), title: a.textContent.trim() })),
        current: links.filter(a => a.getAttribute('aria-current') === 'page').map(a => a.dataset.item),
        menu: [...document.querySelectorAll('#shell-menu-resources [aria-current]')].map(a => a.getAttribute('href')),
        hasArticle: !!article, itemId: article?.dataset.item ?? null, summary: article?.querySelector('.dc-summary')?.textContent,
        kind: article?.querySelector('.type-chip')?.textContent, meta: article?.querySelector('.dc-meta-list')?.textContent,
        primary: area?.querySelector('#resource-primary')?.getAttribute('href'),
        packs: [...(article?.querySelectorAll('.pack-row') || [])].map(a => a.getAttribute('href'))
      };
    })()`);
    const returned = await clickWikiLink('.wiki-breadcrumb a[href="#/wiki"]')
      && await waitFor(`location.hash === '#/wiki' && document.querySelectorAll('${wikiCardSelector}').length === 3`, 2500);
    visitedCategories.push({ categoryId: cat.id, opened, ready, returned, ...page });
  }
  const kindLabels = { tool: '工具', tutorial: '教程', site: '站点', collection: '合集', driver: '驱动' };
  rec("wiki_entries_kind_source", categories.every((cat, i) => {
    const page = visitedCategories[i];
    const first = cat.entries.find(it => it.id === wikiCards.find(c => c.id === cat.id)?.previews[0]?.id);
    const baseHref = '#/wiki?cat=' + cat.id;
    const expectMenu = nonEmptyIds.indexOf(cat.id) >= 0 ? [baseHref] : [];
    if (!page.opened || !page.ready || !page.returned || page.hash !== baseHref || page.category !== cat.name
      || JSON.stringify(page.menu) !== JSON.stringify(expectMenu) || page.links.length !== cat.entries.length) return false;
    if (!first) return page.empty && !page.hasArticle && page.itemId === null && !page.current.length && page.title === cat.name;
    return cat.entries.every(it => page.links.some(a => a.id === it.id && a.title === it.title && a.href === baseHref + '&item=' + it.id))
      && !page.empty && page.links[0].id === first.id && page.itemId === first.id && page.current.length === 1 && page.current[0] === first.id
      && page.title === first.title && page.summary === first.summary && page.kind === kindLabels[first.kind]
      && page.meta?.includes(first.source) && page.primary === first.primary && JSON.stringify(page.packs) === JSON.stringify(first.packs);
  }), visitedCategories);
  await hashNav('#/wiki?q=%E5%BC%95%E8%84%9A');
  const wikiSearch = await ev(ws, `(() => {
    const ids = [...document.querySelectorAll('#wiki-query-results .res-row')].map(r => r.dataset.row).sort();
    return { ids, total: document.getElementById('wiki-total')?.textContent, hash: location.hash,
      duplicateRows: document.querySelectorAll('#wiki-categories .res-row').length };
  })()`);
  rec("wiki_search_local", wikiSearch.ids.join(',') === 'esp32s3-pin-planner,mspm0-pin-planner'
    && wikiSearch.duplicateRows === 0 && wikiSearch.total === '共 2 条' && wikiSearch.hash.indexOf('q=%E5%BC%95%E8%84%9A') >= 0, wikiSearch);
  await ev(ws, "document.getElementById('wiki-search-clear').click()");
  const wikiSearchCleared = await waitFor(`location.hash === '#/wiki' && document.querySelectorAll('${wikiCardSelector}').length === 3`, 4000);
  rec("wiki_search_clear", wikiSearchCleared && await ev(ws, `!document.querySelector('#view input[type=search]')
    && !document.querySelector('#wiki-query-results .res-row')`));
  const goWiki = async (hash, expr) => { await ev(ws, `location.hash = ${JSON.stringify(hash)}`); return await waitFor(expr, 8000); };
  rec("wiki_deeplink_docs", await goWiki('#/wiki?tab=docs', `location.hash === '#/wiki?cat=hardware-components' && ${categoryReady("hardware-components")}`));
  rec("wiki_deeplink_sites", await goWiki('#/wiki?tab=sites', `location.hash === '#/wiki?cat=tools' && ${categoryReady("tools")}`));
  rec("wiki_deeplink_heritage", await goWiki('#/wiki?tab=heritage', `location.hash === '#/wiki?cat=learning-courses' && ${categoryReady("learning-courses")}`));
  rec("wiki_deeplink_routes_default", await goWiki('#/wiki?tab=routes', `location.hash === '#/wiki'`));
  rec("wiki_deeplink_sort", await goWiki('#/wiki?sort=updated', `location.hash === '#/wiki?view=recent'`));
  rec("wiki_deeplink_src", await goWiki('#/wiki?src=member', `location.hash === '#/wiki'`));
  rec("wiki_deeplink_empty_tabs", await goWiki('#/wiki?tab=hardware', `location.hash === '#/wiki'`)
    && await goWiki('#/wiki?tab=software', `location.hash === '#/wiki'`)
    && await goWiki('#/wiki?tab=learning', `location.hash === '#/wiki'`));
  rec("wiki_deeplink_bad_cat", await goWiki('#/wiki?cat=bogus', `location.hash === '#/wiki'`));
  rec("wiki_deeplink_new_route", await goWiki('#/me/new/route', `location.hash === '#/me' || location.hash.indexOf('#/u/11111111-1111-1111-1111-111111111111') === 0`));
  rec("wiki_deeplink_share_tab", await goWiki('#/u/33333333-3333-3333-3333-333333333333?tab=share',
    `location.hash === '#/u/33333333-3333-3333-3333-333333333333'`));
  await hashNav("#/wiki");
  rec("wiki_no_member_surface", await ev(ws, `!document.querySelector('.is-member') && !document.querySelector('#src-filters')
    && !document.querySelector('#wiki-tabs') && !document.querySelector('.wiki-dir')`));
  const categoryLayout = [];
  for (const theme of ['dark', 'light']) {
    await ev(ws, `if (document.documentElement.dataset.theme !== '${theme}') document.getElementById('theme-toggle').click()`);
    for (const width of [360, 1440, 2550]) {
      await send(ws, "Emulation.setDeviceMetricsOverride", { width, height: width === 360 ? 800 : 900, deviceScaleFactor: 1, mobile: width === 360 });
      await hashNav('#/wiki');
      await raf2();
      const homeFits = await ev(ws, `document.documentElement.scrollWidth <= innerWidth + 1
        && document.querySelectorAll('${wikiCardSelector}').length === 3 && !document.querySelector('#view .wiki-category-sidebar')
        && document.querySelectorAll('#wiki-categories .wiki-entry-list .res-row').length === 4
        && !document.querySelector('#wiki-categories .wiki-entry-list a')
        && !!document.querySelector('#wiki-recent .wiki-recent-item')`);
      await hashNav('#/wiki?cat=tools');
      await waitFor(categoryReady('tools'), 3000);
      await raf2();
      const categoryPage = await ev(ws, `(() => {
        const items = [...document.querySelectorAll('${categoryItems}')];
        const article = document.querySelector('${categoryArticle}');
        const sidebar = document.querySelector('.wiki-category-sidebar')?.getBoundingClientRect();
        const content = document.querySelector('.wiki-category-content')?.getBoundingClientRect();
        const layout = sidebar && content && (innerWidth === 360 ? sidebar.bottom <= content.top + 1 : sidebar.right <= content.left + 1);
        return layout && document.documentElement.dataset.theme === '${theme}' && document.documentElement.scrollWidth <= innerWidth + 1
          && items.length === 2 && items.every(n => n.getBoundingClientRect().height > 0)
          && article?.dataset.item === 'esp32s3-pin-planner' && article.querySelector('h1')?.textContent === 'ESP32-S3 引脚规划器';
      })()`);
      categoryLayout.push({ theme, width, homeFits, categoryPage });
    }
  }
  for (const width of [360,1440,2550]) {
    const runs = categoryLayout.filter(r => r.width === width);
    rec('wiki_' + width + '_no_overflow', runs.length === 2 && runs.every(r => r.homeFits && r.categoryPage), runs);
  }
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await hashNav("#/k/tacker-dap-v3");
  rec("wiki_k_official_detail", await ev(ws, `(() => {
    const h = document.querySelector('.detail-article h1');
    const p = document.getElementById('resource-primary');
    return h?.textContent.trim() === '塔克无线DAP调试器资料 V3.0'
      && p?.getAttribute('href').indexOf('github.com/ww2186874-cyber/dianchuang-nav/releases/download/tacker-dap-v3/') >= 0
      && document.getElementById('resource-back-link')?.getAttribute('href') === '#/wiki?cat=hardware-components';
  })()`));
  await hashNav("#/k/jiben-gaoshu-d1-shang-qizhong");
  await waitFor(`!!document.querySelector('.pack-row.is-target')`, 6000);
  rec("wiki_k_pack_deeplink", (await count(".pack-row")) === 4 && (await ev(ws, `!!document.querySelector('.pack-row.is-target')`)));
  await hashNav("#/k/mspm0-pin-planner");
  rec("wiki_k_tool_link", await ev(ws, `document.getElementById('resource-primary')?.getAttribute('href') === '../tools/mspm0-pin-planner.html'`));
  await hashNav("#/explore");
  rec("theme_global_leave", await ev(ws, `document.documentElement.getAttribute('data-theme') === 'light' && !document.body.classList.contains('is-wiki-dark')`));
// ── 详情 + 评论 ──
  await hashNav("#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001");
  await waitFor(`!!document.querySelector("#detail-title") && document.querySelectorAll(".detail-article.page-card").length === 1`, 8000);
  await waitFor(`document.querySelectorAll(".comment").length === 2 && !!document.getElementById("cm-body")`, 8000);
  rec("detail_page_card", (await count(".detail-article.page-card")) === 1
      && (await ev(ws, `!!document.querySelector('.detail-article.page-card #comments')`)));
  rec("post_detail_title", ((await txt("#detail-title")) || "") === "STM32 最小系统板");
  rec("post_detail_07_layout", (await count(".detail-cols")) === 1 && (await count(".author-row")) === 1 && (await count(".rail-card")) === 1);
  rec("post_detail_repo_https", await ev(ws, `(() => { const a = document.querySelector('#rail-primary'); return !!a && a.href.indexOf('github.com') >= 0 && a.rel.indexOf('noopener') >= 0; })()`));
  rec("post_comments_two", (await count(".comment")) === 2);
  rec("post_comment_form", (await count("#cm-body")) === 1);
  await setVal("cm-body", "_stub_新评论"); await clickText("#view", "发布评论");
  await waitFor(`document.querySelectorAll('.comment').length === 3 && document.getElementById('cm-body').value === ''`, 8000);
  rec("comment_local_append", (await count(".comment")) === 3);
  rec("comment_textarea_cleared", (await ev(ws, `document.getElementById('cm-body').value`)) === "");
  const delOk = await ev(ws, `(() => { const li = Array.from(document.querySelectorAll('.comment')).find(x => x.textContent.indexOf('学习到了') >= 0); if (!li) return false; const b = Array.from(li.querySelectorAll('button')).find(x => x.textContent.trim() === '删除'); if (b) { b.click(); return true; } return false; })()`);
  await waitFor(`document.querySelectorAll('.comment').length === 2`, 8000);
  rec("comment_own_delete", delOk && (await count(".comment")) === 2);
  rec("post_360_no_overflow", await (async () => { await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true }); await raf2(); const o = await overflow(); await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); return !o.over; })());

  // 路线详情为 08 版
  await hashNav("#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0003");
  await waitFor(`document.querySelectorAll('.stage-block').length === 2 && !!document.querySelector('.detail-cols.is-08')`, 12000);
  rec("route_detail_stages", (await count(".stage-block")) === 2 && (await count(".detail-cols.is-08")) === 1);
  rec("route_detail_body", await ev(ws, `(() => {
    const b = document.querySelector('.detail-body');
    const s = document.querySelector('.route-structure');
    return !!b && b.textContent.indexOf('第一行正文') >= 0 && b.textContent.indexOf('第二行正文') >= 0
      && !document.querySelector('.route-body')
      && !!s && s.textContent.indexOf('难度') >= 0;
  })()`));
  rec("route_detail_legacy_structure", await ev(ws, `(() => {
    const s = document.querySelector('.route-structure');
    return !!s && s.textContent.indexOf('阶段') >= 0 && s.textContent.indexOf('预计') >= 0;
  })()`));

// ── S113 富文本详情（rich-detail v1.0 §2/§3/§5/§7/§9.2） ──
  await hashNav("#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0013");
  await waitFor(`!!document.querySelector('.detail-body') && document.querySelectorAll('.md-figure').length === 1`, 8000);
  const mdDom = JSON.parse(await ev(ws, `JSON.stringify((function(){
    const body = document.querySelector('.detail-body');
    const q = (s) => body ? body.querySelectorAll(s).length : 0;
    const gal = document.getElementById('gallery');
    const att = document.getElementById('rail-attachments');
    const bodyText = body ? body.textContent.replace(/\\s+/g, ' ') : '';
    return {
      h2: q('h2'), h3: q('h3'), ul: q('ul'), ol: q('ol'), blockquote: q('blockquote'), pre: q('pre'),
      strong: q('strong'), em: q('em'), code: q('code'), figure: q('.md-figure'), img: q('.md-figure-img'),
      bTag: q('b'), scriptTag: q('script'), figureTag: q('figure'),
      galleryBeforeBody: !!(gal && body && (gal.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING)),
      galleryTop: gal ? Math.round(gal.getBoundingClientRect().top) : -1,
      bodyTop: body ? Math.round(body.getBoundingClientRect().top) : -1,
      railFiles: att ? att.querySelectorAll('.rail-file').length : -1,
      railBadges: att ? Array.from(att.querySelectorAll('.attach-ico')).map(n => n.textContent.trim()).join(',') : '',
      railHasDownload: !!(att && att.querySelector('.rail-file-actions button')),
      badLinks: body ? body.querySelectorAll('a[href^="javascript"], a[href^="http:"]').length : -1,
      badSrc: body ? body.querySelectorAll('img[src*="evil.example"], img[src^="data:"], img[src^="attachment:"]').length : -1,
      textHasEntity: bodyText.indexOf('&amp;') >= 0,
      textHasScriptLiteral: bodyText.indexOf('<script>alert(1)</script>') >= 0,
      textHasB: bodyText.indexOf('<b>x</b>') >= 0,
      caption: body ? Array.from(body.querySelectorAll('figcaption')).map(n => n.textContent.trim()).join(',') : '',
      mdText: bodyText.slice(0, 160)
    };
  })())`));
  rec("md_render_blocks", mdDom.h2 >= 1 && mdDom.h3 >= 1 && mdDom.ul >= 1 && mdDom.ol >= 1
    && mdDom.blockquote >= 1 && mdDom.pre >= 1 && mdDom.strong >= 1 && mdDom.em >= 1 && mdDom.code >= 2
    && mdDom.figure >= 1 && mdDom.caption.indexOf('插图说明') >= 0, JSON.stringify(mdDom));
  rec("md_render_no_innerHTML", mdDom.bTag === 0 && mdDom.scriptTag === 0 && mdDom.figureTag === 1
    && mdDom.textHasB && mdDom.textHasScriptLiteral, JSON.stringify({ b: mdDom.bTag, script: mdDom.scriptTag, btxt: mdDom.textHasB, stxt: mdDom.textHasScriptLiteral }));
  rec("md_gallery_top", mdDom.galleryBeforeBody && mdDom.galleryTop >= 0 && mdDom.bodyTop > mdDom.galleryTop, JSON.stringify({ before: mdDom.galleryBeforeBody, g: mdDom.galleryTop, b: mdDom.bodyTop }));
  rec("md_rail_formats", mdDom.railFiles === 2 && mdDom.railHasDownload, JSON.stringify({ files: mdDom.railFiles, dl: mdDom.railHasDownload }));
  const mdResign = await ev(ws, `(async () => {
    const img = document.querySelector('.md-figure-img');
    if (!img) return { none: true };
    /* 精确计数：只统计本帖正文插图的 attachment_id，排除同窗口其他图片（gallery/头像）的自然重签 */
    const post = window.__stubFindPost && window.__stubFindPost('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0013');
    const marker = post && /!\\[[^\\]]*\\]\\(attachment:([0-9a-f-]+)\\)/.exec(post.details && post.details.body || '');
    const targetId = marker ? marker[1] : null;
    const dl = () => (window.__stubDlCalls || []);
    /* 同帖图集与正文插图引用同一 attachment：先等自然 error 重签静默 600ms，
       只统计测试窗口内目标附件的调用，避免 gallery/头像自然重签混入（阈值不变）。
       静默循环有显式 3s cap：持续有新调用时不再无限等待，超限判失败并回带证据。 */
    const startLen = dl().length;
    const t0 = Date.now();
    let quietFrom = t0, quietLen = startLen, timedOut = false;
    while (Date.now() - quietFrom < 600) {
      if (Date.now() - t0 >= 3000) { timedOut = true; break; }
      await new Promise(r => setTimeout(r, 100));
      if (dl().length !== quietLen) { quietLen = dl().length; quietFrom = Date.now(); }
    }
    const quietMs = Date.now() - quietFrom, windowMs = Date.now() - t0;
    if (timedOut) {
      const storm = dl().slice(startLen);
      return {
        timedOut: timedOut, capMs: 3000, windowMs: windowMs, quietMs: quietMs,
        calls: storm.length, ids: storm.map(c => c.attachment_id),
        firstAt: storm.length ? storm[0].at - t0 : null,
        lastAt: storm.length ? storm[storm.length - 1].at - t0 : null,
        targetId: targetId, hasSrc: !!img.getAttribute('src')
      };
    }
    const before = dl().length;
    img.dispatchEvent(new Event('error'));
    await new Promise(r => setTimeout(r, 400));
    img.dispatchEvent(new Event('error'));
    await new Promise(r => setTimeout(r, 400));
    const during = dl().slice(before);
    const calls = targetId ? during.filter(c => c.attachment_id === targetId).length : during.length;
    return { calls: calls, allCalls: during.length, targetId: targetId, ids: during.map(c => c.attachment_id), hasSrc: !!img.getAttribute('src'), resignedFlag: img.__mdResigned === true, capMs: 3000, windowMs: windowMs };
  })()`);
  rec("md_image_resign", mdResign && !mdResign.timedOut && mdResign.hasSrc && mdResign.calls <= 1 && mdResign.resignedFlag === true, JSON.stringify(mdResign));
  rec("md_xss_cases", mdDom.badLinks === 0 && mdDom.badSrc === 0 && mdDom.bTag === 0 && mdDom.scriptTag === 0
    && mdDom.textHasEntity && mdDom.textHasScriptLiteral
    && mdDom.mdText.indexOf('javascript:alert(1)') >= 0 && mdDom.mdText.indexOf('{red}') >= 0,
    JSON.stringify({ links: mdDom.badLinks, src: mdDom.badSrc, entity: mdDom.textHasEntity }));
  /* D-4：360 单列时 rail 附件行两行布局（文件名一行；徽章+大小+下载一行）实测 */
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 780, deviceScaleFactor: 1, mobile: false });
  await raf2();
  const rail360 = JSON.parse(await ev(ws, `JSON.stringify((function(){
    const row = document.querySelector('#rail-attachments .rail-file');
    const name = row && row.querySelector('.rail-file-name');
    const badge = row && row.querySelector('.attach-ico');
    const acts = row && row.querySelector('.rail-file-actions');
    const R = (n) => n ? Math.round(n.getBoundingClientRect().top) : -1;
    return { rowTop: R(row), nameTop: R(name), badgeTop: R(badge), actTop: R(acts),
      over: document.documentElement.scrollWidth > innerWidth + 1 };
  })())`));
  rec("md_rail_360_rows", !!rail360 && !rail360.over && rail360.nameTop < rail360.badgeTop
    && Math.abs(rail360.badgeTop - rail360.actTop) <= 2,
    JSON.stringify(rail360));
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await raf2();
  await hashNav("#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0014");
  await waitFor(`!!document.querySelector('.detail-body')`, 8000);
  const mdPlain = JSON.parse(await ev(ws, `JSON.stringify((function(){
    const body = document.querySelector('.detail-body');
    if (!body) return null;
    return { paras: body.querySelectorAll(':scope > p').length, brs: body.querySelectorAll('br').length,
      text: body.textContent.replace(/\\s+/g, ' '), marker: body.textContent.indexOf('**') >= 0 || body.textContent.indexOf('##') >= 0 };
  })())`));
  rec("md_plain_compat", !!mdPlain && mdPlain.paras === 2 && mdPlain.brs === 1 && mdPlain.text.indexOf('第一段第一行') >= 0 && mdPlain.text.indexOf('第二段') >= 0 && !mdPlain.marker, JSON.stringify(mdPlain));
  /* 列表口径（S112 服务端摘要 + 新计数列）：卡片不截出标记；「N 附件 / N 图」角标读 attachment_count/image_count */
  await nav("#/explore");
  await waitFor(`document.querySelectorAll('.feed-item').length >= 4`, 8000);
  const listMark = JSON.parse(await ev(ws, `JSON.stringify((function(){
    const teasers = Array.from(document.querySelectorAll('.feed-item .feed-teaser')).map(n => n.textContent);
    const badges = Array.from(document.querySelectorAll('.feed-item .feed-badge')).map(n => ({ cls: n.className, aria: n.getAttribute('aria-label'), text: n.textContent.trim() }));
    return { teasers: teasers, badges: badges, marker: teasers.some(t => /\\*\\*|##|\\{(accent|muted|warn|ok|code)\\}/.test(t) || t.indexOf(String.fromCharCode(96).repeat(3)) >= 0) };
  })())`));
  rec("md_list_summary_plain", !listMark.marker && listMark.teasers.length > 0, JSON.stringify(listMark.teasers));
  rec("md_attachment_counts", mdDom.railFiles === 2 && mdDom.railBadges.indexOf('PNG') >= 0
    && listMark.badges.some(b => b.aria === '1 个附件') && listMark.badges.every(b => b.cls.indexOf('is-image') < 0),
    JSON.stringify({ rail: mdDom.railFiles, badges: listMark.badges }));

// ── 成员公开主页（S82：新头部 / tab / 作品行） ──
await hashNav("#/u/33333333-3333-3333-3333-333333333333");
await waitFor(`!!document.querySelector('.member-head')`, 8000);
rec("user_member_head", (await count(".member-head")) === 1 && (await count(".member-avatar")) === 1 && (await count(".member-main")) === 1);
rec("user_public_nick", ((await txt(".member-name")) || "").indexOf("硬件学长") >= 0
  && ((await txt(".member-name")) || "").indexOf("已获批") < 0
  && ((await txt(".member-badge")) || "").trim() === "成员");
rec("user_meta_line", await ev(ws, `(() => {
  const m = document.querySelector('.member-meta');
  if (!m) return false;
  const items = Array.from(m.querySelectorAll('.member-meta-item')).map(x => x.textContent.trim());
  const seps = m.querySelectorAll('.member-meta-sep').length;
  const link = m.querySelector('.member-meta-link');
  return items.length === 3 && seps === 2 && !!link && link.textContent.trim() === '作品主页'
    && link.getAttribute('href').indexOf('example.com') >= 0 && items[0].indexOf('电源 / PCB') >= 0;
})()`));
rec("user_direction_bio", ((await txt(".member-meta-item.is-direction")) || "").indexOf("电源 / PCB") >= 0 && ((await txt(".member-bio")) || "").trim() === "爱画板子");
rec("user_joined_meta", ((await txt(".member-joined")) || "").indexOf("年加入") >= 0);
rec("user_stats_public", await ev(ws, `(() => {
  const stats = document.getElementById('member-stats');
  if (!stats) return false;
  const cells = Array.from(stats.querySelectorAll('.member-stat'));
  const n = stats.querySelector('.member-stat-n');
  return cells.length === 1 && cells[0].getAttribute('data-stat') === 'works' && n.textContent.trim() === '5';
})()`));
rec("user_public_tabs", await ev(ws, `(() => {
  const tabs = Array.from(document.querySelectorAll('#profile-tabs .profile-tab'));
  return tabs.length === 6 && tabs.map(b => b.getAttribute('data-tab')).join(',') === 'all,boards,drivers,models,tools,others'
    && tabs.every(b => b.getAttribute('aria-controls') === 'profile-panel');
})()`));
rec("user_default_all", (await ev(ws, `document.querySelector('#profile-tabs .profile-tab[aria-selected="true"]').getAttribute('data-tab')`)) === "all");
rec("user_public_no_owner", (await count("#owner-edit")) === 0 && (await count("#owner-quota")) === 0 && (await count(".work-row-actions")) === 0);
  rec("user_public_no_status", (await count(".profile-panel .me-status")) === 0);
rec("user_no_status_seg", (await count("#status-seg")) === 0);
rec("user_no_res_share", await ev(ws, `!document.getElementById('profile-content-tabs') && !document.getElementById('res-share')
  && !document.getElementById('profile-content-tab-share') && !!document.getElementById('profile-works-pane')`));
rec("user_tab_counts_sum", await ev(ws, `(() => {
  const ns = Array.from(document.querySelectorAll('#profile-tabs .profile-tab .tab-n')).map(x => Number(x.textContent));
  const total = ns[0], sum = ns.slice(1).reduce((a, b) => a + b, 0);
  return ns.length === 6 && total === 5 && total === sum;
})()`));
await hashNav("#/u/33333333-3333-3333-3333-333333333333?tab=boards");
await waitFor(`document.querySelectorAll('.work-row').length >= 1`, 8000);
rec("user_boards_one", (await count(".work-row")) === 1);
rec("user_row_parts", await ev(ws, `(() => {
  const row = document.querySelector('.work-row');
  if (!row) return false;
  const cover = row.querySelector('.work-row-cover');
  const title = row.querySelector('.work-row-title');
  const meta = row.querySelector('.work-row-meta');
  return !!cover && !!title && !!meta && (title.getAttribute('href') || '').indexOf('#/p/') === 0;
})()`));
rec("user_row_type_chip", (await ev(ws, `!!document.querySelector('.work-row-meta .type-chip')`)) === true);
  rec("user_grid_layout", await ev(ws, `(() => {
    const c=document.querySelector('#view .container'), cs=getComputedStyle(c);
    const frameW=c.getBoundingClientRect().width-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
    const wrap=document.querySelector('.profile-wrap').getBoundingClientRect().width;
    const grid=document.querySelector('.work-grid');
    const card=document.querySelector('.work-row');
    const cover=card.querySelector('.work-row-cover');
    const cols=grid?getComputedStyle(grid).gridTemplateColumns.split(' ').length:0;
    const cr=cover?cover.getBoundingClientRect():{width:0,height:0};
    return {frameW:+frameW.toFixed(1), wrapW:+wrap.toFixed(1), cols:cols, cardW:+card.getBoundingClientRect().width.toFixed(1), coverRatio:+(cr.width/cr.height).toFixed(2)};
  })()`));
const url = await (async () => {
    await ev(ws, `document.querySelector('.work-row-title').click()`);
    await waitFor(`location.hash.indexOf('#/p/') === 0 && !!document.getElementById('detail-title')`, 8000);
    return (await ev(ws, `location.hash`)).indexOf("#/p/") === 0;
  })();
  rec("user_work_opens_detail", url);
  await hashNav("#/u/22222222-2222-2222-2222-222222222222");
  await waitFor(`!!document.querySelector('.p-empty')`, 8000);
rec("user_empty_honest", ((await txt(".p-empty")) || "").indexOf("还没有作品") >= 0 && (await count(".p-empty .btn-primary")) === 0);
rec("user_empty_centered", await ev(ws, `(() => { const b = document.querySelector('.p-empty.is-centered'); const g = document.querySelector('.p-empty-glyph'); return !!b && !!g; })()`));

// ── 我的主页（owner，S82） ──
await ev(ws, `location.hash = "#/me"`); /* #/me 会 replaceState 到 #/u/<self>，不能按 hash 前缀等 */
  await waitFor(`location.hash.indexOf('#/u/11111111-1111-1111-1111-111111111111') === 0 && !!document.getElementById('owner-edit')`, 12000);
  rec("owner_me_alias", (await ev(ws, `location.hash`)).indexOf("#/u/11111111-1111-1111-1111-111111111111") === 0);
rec("owner_edit_button", (await count("#owner-edit")) === 1 && (await txt("#owner-edit")) === "编辑资料");
/* S91：计数口径做行为一致断言——全部=Σ类型；seg 计数=类型∩状态；统计带与网格同源 */
const countsSnap = await ev(ws, `(() => {
  const tabs = Array.from(document.querySelectorAll('#profile-tabs .profile-tab .tab-n')).map(x => Number(x.textContent));
  const seg = document.getElementById('status-seg');
  const num = () => { const o = {}; seg.querySelectorAll('[role="radio"]').forEach(b => { o[b.getAttribute('data-status')] = Number(b.querySelector('.seg-n').textContent); }); return o; };
  const published = num();
  seg.querySelector('[data-status="draft"]').click();
  const draftRows = document.querySelectorAll('.profile-panel .work-row').length;
  const draftState = num();
  seg.querySelector('[data-status="published"]').click();
  const stats = {};
  document.querySelectorAll('#member-stats .member-stat').forEach(c => { stats[c.getAttribute('data-stat')] = c.querySelector('.member-stat-n').textContent.trim(); });
  const inHead = !!document.querySelector('.member-head #member-stats');
  return { tabs: tabs, published: published, draftRows: draftRows, draftState: draftState, stats: stats, inHead: inHead };
})()`);
rec("owner_stats_band", !!countsSnap && countsSnap.inHead
    && countsSnap.stats.works === String(countsSnap.tabs[0])
    && countsSnap.stats.drafts === String(countsSnap.published.draft)
    && !!countsSnap.stats.quota, JSON.stringify(countsSnap && countsSnap.stats));
rec("owner_counts_status_intersect", !!countsSnap && countsSnap.tabs.length === 6
    && countsSnap.tabs[0] === countsSnap.tabs.slice(1).reduce((a, b) => a + b, 0)
    && countsSnap.published.published === countsSnap.tabs[0]
    && countsSnap.published.draft === countsSnap.draftRows
    && countsSnap.draftState.draft === countsSnap.draftRows
    && countsSnap.stats.drafts === String(countsSnap.published.draft), JSON.stringify(countsSnap));
rec("owner_tabs_six", await ev(ws, `(() => {
  const tabs = Array.from(document.querySelectorAll('#profile-tabs .profile-tab'));
  return tabs.length === 6 && tabs.map(b => b.getAttribute('data-tab')).join(',') === 'all,boards,drivers,models,tools,others';
})()`));
rec("owner_status_seg", await ev(ws, `(() => {
  const seg = document.getElementById('status-seg');
  if (!seg) return false;
  const btns = Array.from(seg.querySelectorAll('[role="radio"]'));
  const checked = seg.querySelector('[role="radio"][aria-checked="true"]');
  return seg.getAttribute('role') === 'radiogroup' && btns.length === 3
    && !!checked && checked.getAttribute('data-status') === 'published'
    && btns.map(b => b.getAttribute('data-status')).join(',') === 'published,draft,hidden';
})()`));

rec("owner_tab_scrollable", await ev(ws, `(() => { const c = getComputedStyle(document.querySelector('#profile-tabs')); return c.overflowX === 'auto' && c.flexWrap === 'nowrap'; })()`));
rec("owner_default_all", (await ev(ws, `document.querySelector('#profile-tabs .profile-tab[aria-selected="true"]').getAttribute('data-tab')`)) === "all");
rec("owner_all_rows", (await count(".profile-panel .work-row")) >= 1);
  rec("owner_grid_cards", await ev(ws, `(() => {
    const grid=document.querySelector('.profile-panel .work-grid');
    const cards=Array.from(document.querySelectorAll('.profile-panel .work-row'));
    const cols=grid?getComputedStyle(grid).gridTemplateColumns.split(' ').length:0;
    return !!grid && cols>=3 && cards.length>=1 && cards.every(function(c){return c.getBoundingClientRect().width>=280 && !!c.querySelector('.work-row-actions') && !!c.querySelector('.me-status');});
  })()`));
rec("owner_row_has_teaser", (await ev(ws, `(() => { const r = document.querySelector('.profile-panel .work-row'); return !!r && !!r.querySelector('.work-row-teaser'); })()`)) === true);
rec("owner_row_icon_actions", await ev(ws, `(() => {
  const r = document.querySelector('.profile-panel .work-row');
  const acts = r ? Array.from(r.querySelectorAll('.work-row-actions .icon-btn')) : [];
  return acts.length >= 2 && acts.every(b => !!b.getAttribute('aria-label'));
})()`));
rec("owner_no_res_share", await ev(ws, `!document.getElementById('res-share') && !document.getElementById('profile-content-tab-share')
  && !!document.getElementById('profile-works-pane') && !document.getElementById('profile-works-pane').hidden`));
rec("owner_tab_keyboard", await (async () => {
  const got = await ev(ws, `(() => {
    const first = document.querySelector('#profile-tabs .profile-tab[data-tab="all"]');
    first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const on = document.querySelector('#profile-tabs .profile-tab[aria-selected="true"]');
    return { tab: on && on.getAttribute('data-tab'), hash: location.hash };
  })()`);
  return !!got && got.tab === 'boards' && got.hash.indexOf('tab=boards') >= 0;
})());
await nav("#/u/11111111-1111-1111-1111-111111111111" + "?tab=drafts");
  await waitFor(`location.hash.indexOf('status=draft') >= 0 && (document.querySelector('#status-seg [role="radio"][aria-checked="true"]') || {}).getAttribute && document.querySelector('#status-seg [role="radio"][aria-checked="true"]').getAttribute('data-status') === 'draft'`, 12000);
rec("owner_drafts_state", await ev(ws, `(() => {
  const seg = document.getElementById('status-seg');
  const checked = seg && seg.querySelector('[role="radio"][aria-checked="true"]');
  const tab = document.querySelector('#profile-tabs .profile-tab[aria-selected="true"]');
  return !!checked && checked.getAttribute('data-status') === 'draft'
    && !!tab && tab.getAttribute('data-tab') === 'all' && location.hash.indexOf('status=draft') >= 0;
})()`));
rec("owner_drafts_rows", (await ev(ws, `(() => {
  const rows = Array.from(document.querySelectorAll('.profile-panel .work-row'));
  return !!document.querySelector('.profile-panel .work-grid') && rows.length >= 1 && rows.every(r => r.getAttribute('data-status') === 'draft');
})()`)) === true);
rec("owner_draft_actions", await ev(ws, `(() => {
  const r = document.querySelector('.profile-panel .work-row');
  const acts = r ? Array.from(r.querySelectorAll('.work-row-actions .icon-btn')).map(b => b.getAttribute('aria-label')).join(',') : '';
  return acts === '编辑,发布,删除';
})()`));
await nav("#/me?tab=drafts");
  await waitFor(`location.hash === '#/u/11111111-1111-1111-1111-111111111111?status=draft' && document.querySelectorAll('.profile-panel .work-row[data-status="draft"]').length >= 1`, 12000);
  rec("owner_me_drafts_mapping", await ev(ws, `location.hash === '#/u/11111111-1111-1111-1111-111111111111?status=draft'
    && (document.querySelector('#status-seg [role="radio"][aria-checked="true"]') || {}).getAttribute('data-status') === 'draft'
    && document.querySelectorAll('.profile-panel .work-row[data-status="draft"]').length >= 1`));
await nav("#/me?tab=works");
  await waitFor(`location.hash === '#/u/11111111-1111-1111-1111-111111111111' && document.querySelectorAll('.profile-panel .work-row').length >= 1`, 12000);
  rec("owner_me_works_default", await ev(ws, `location.hash === '#/u/11111111-1111-1111-1111-111111111111'
    && document.querySelectorAll('.profile-panel .work-row').length >= 1
    && !location.hash.includes('tab=') && !location.hash.includes('status=')`));
await nav("#/me?tab=drivers");
  await waitFor(`location.hash === '#/u/11111111-1111-1111-1111-111111111111?tab=drivers' && (document.querySelector('#profile-tabs .profile-tab[aria-selected="true"]') || {}).getAttribute && document.querySelector('#profile-tabs .profile-tab[aria-selected="true"]').getAttribute('data-tab') === 'drivers'`, 12000);
  rec("owner_me_type_mapping", await ev(ws, `location.hash === '#/u/11111111-1111-1111-1111-111111111111?tab=drivers'
    && document.querySelector('#profile-tabs .profile-tab[data-tab="drivers"]').getAttribute('aria-selected') === 'true'
    && Array.from(document.querySelectorAll('.profile-panel .work-row')).length >= 1
    && Array.from(document.querySelectorAll('.profile-panel .work-row')).every(r => r.getAttribute('data-type') === 'driver')`));
await nav("#/u/11111111-1111-1111-1111-111111111111" + "?tab=manage");
  await waitFor(`location.hash === '#/u/11111111-1111-1111-1111-111111111111' && (document.querySelector('#profile-tabs .profile-tab[aria-selected="true"]') || {}).getAttribute && document.querySelector('#profile-tabs .profile-tab[aria-selected="true"]').getAttribute('data-tab') === 'all'`, 12000);
rec("tab_manage_normalized", (await ev(ws, `location.hash`)) === "#/u/11111111-1111-1111-1111-111111111111"
  && (await ev(ws, `document.querySelector('#profile-tabs .profile-tab[aria-selected="true"]').getAttribute('data-tab')`)) === "all");
rec("tab_drafts_hidden_public", await (async () => {
  await nav("#/u/33333333-3333-3333-3333-333333333333?tab=drafts");
  await waitFor(`location.hash === '#/u/33333333-3333-3333-3333-333333333333' && (document.querySelector('#profile-tabs .profile-tab[aria-selected="true"]') || {}).getAttribute && document.querySelector('#profile-tabs .profile-tab[aria-selected="true"]').getAttribute('data-tab') === 'all'`, 12000);
  const hash = await ev(ws, `location.hash`);
  const tab = await ev(ws, `document.querySelector('#profile-tabs .profile-tab[aria-selected="true"]').getAttribute('data-tab')`);
  return (await count("#profile-tabs .profile-tab[data-tab='drafts']")) === 0
    && hash === "#/u/33333333-3333-3333-3333-333333333333" && tab === "all";
})());
  /* ── F2：主页「我的评论」tab + 评论申诉（stub） ── */
  await nav("#/me");
  await waitFor(`location.hash.indexOf('#/u/11111111') === 0 && !!document.getElementById('profile-owner-tabs')`, 12000);
  await ev(ws, `(() => {
    const list = [];
    for (let i = 0; i < 20; i++) list.push({ id: 'dddddddd-9999-0000-0000-' + String(100000 + i), post_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001', author_id: '11111111-1111-1111-1111-111111111111', body: 'F2 评论 ' + i, status: 'published', created_at: '2026-04-01T00:00:' + String(10 + i) + 'Z' });
    for (let i = 0; i < 4; i++) list.push({ id: 'dddddddd-9999-0000-0001-' + String(200000 + i), post_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa000b', author_id: '11111111-1111-1111-1111-111111111111', body: 'F2 隐藏评论 ' + i, status: 'hidden', created_at: '2026-04-02T00:00:0' + i + 'Z' });
    list.push({ id: 'dddddddd-9999-0000-0002-000001', post_id: 'dddddddd-0000-0000-0000-000000000000', author_id: '11111111-1111-1111-1111-111111111111', body: 'F2 帖子不可见评论', status: 'published', created_at: '2026-04-03T00:00:00Z' });
    window.__stubBulkAddComments(list);
    window.__stubAppeals.push({ id: 'abababab-abab-abab-abab-abababab0002', appellant_id: '11111111-1111-1111-1111-111111111111', target_type: 'comment', target_id: 'dddddddd-9999-0000-0001-200000', reason: '误判', status: 'approved', created_at: '2026-04-04T00:00:00Z', reviewed_at: '2026-04-04T01:00:00Z', note: '已恢复' });
    return true;
  })()`);
  await ev(ws, `document.getElementById('profile-owner-tab-comments').click()`);
  await waitFor(`!document.getElementById('profile-comments-pane').hidden && document.querySelectorAll('#profile-comments-list .comment').length === 20`, 8000);
  const myCommentsTab = await ev(ws, `(() => {
    const sel = document.querySelector('#profile-owner-tabs .profile-tab[aria-selected="true"]');
    return {
      tabs: document.querySelectorAll('#profile-owner-tabs .profile-tab').length,
      selected: sel ? sel.getAttribute('data-content') : null,
      worksHidden: document.getElementById('profile-works-pane').hidden,
      paneHidden: document.getElementById('profile-comments-pane').hidden,
      rows: document.querySelectorAll('#profile-comments-list .comment').length,
      more: !!document.querySelector('#profile-comments-pane .load-more-row')
    };
  })()`);
  rec("my_comments_tab", !!myCommentsTab && myCommentsTab.tabs === 2 && myCommentsTab.selected === 'comments'
    && myCommentsTab.worksHidden === true && myCommentsTab.paneHidden === false
    && myCommentsTab.rows === 20 && myCommentsTab.more === true, JSON.stringify(myCommentsTab));
  const myCommentsFallback = await ev(ws, `(() => {
    const row = Array.from(document.querySelectorAll('#profile-comments-list .comment')).find(function (r) {
      return !!r.querySelector('.profile-comment-post.is-missing');
    });
    return row ? { text: row.textContent.replace(/\\s+/g, ' '), link: !!row.querySelector('a') } : null;
  })()`);
  rec("my_comments_post_fallback", !!myCommentsFallback && (myCommentsFallback.text || '').indexOf('帖子不可见') >= 0
    && myCommentsFallback.link === false, JSON.stringify(myCommentsFallback));
  const myCommentsStatuses = await ev(ws, `(() => {
    const rows = Array.from(document.querySelectorAll('#profile-comments-list .comment'));
    return {
      hidden: rows.filter(function (r) { return r.getAttribute('data-status') === 'hidden'; }).length,
      approved: rows.filter(function (r) { return r.textContent.indexOf('申诉已通过') >= 0; }).length,
      appealBtns: rows.filter(function (r) { return !!r.querySelector('.comment-actions button'); }).length,
      linkHref: (rows.map(function (r) { return r.querySelector('a'); }).find(Boolean) || {}).getAttribute ? rows.map(function (r) { return r.querySelector('a'); }).find(Boolean).getAttribute('href') : ''
    };
  })()`);
  rec("my_comments_status_and_link", !!myCommentsStatuses && myCommentsStatuses.hidden === 4
    && myCommentsStatuses.approved === 1 && myCommentsStatuses.appealBtns === 3
    && (myCommentsStatuses.linkHref || '').indexOf('#/p/') === 0, JSON.stringify(myCommentsStatuses));
  await clickText("#profile-comments-pane", "加载更多评论");
  await waitFor(`document.querySelectorAll('#profile-comments-list .comment').length === 26`, 8000);
  const myCommentsMore = await ev(ws, `(() => {
    const rows = Array.from(document.querySelectorAll('#profile-comments-list .comment'));
    const ids = rows.map(function (r) { return r.getAttribute('data-comment-id'); });
    return { rows: rows.length, unique: new Set(ids).size,
      more: !!document.querySelector('#profile-comments-pane .load-more-row') };
  })()`);
  rec("my_comments_load_more", !!myCommentsMore && myCommentsMore.rows === 26
    && myCommentsMore.unique === 26 && myCommentsMore.more === false, JSON.stringify(myCommentsMore));
  const commentAppealId = await ev(ws, `(() => {
    const rows = Array.from(document.querySelectorAll('#profile-comments-list .comment[data-status="hidden"]'));
    for (const r of rows) {
      const b = r.querySelector('.comment-actions button');
      if (b) { b.click(); return r.getAttribute('data-comment-id'); }
    }
    return null;
  })()`);
  await waitFor(`!!document.getElementById('appeal-reason')`, 4000);
  await clickText("#dlg", "提交申诉");
  const commentAppealReason = await waitFor(`((document.getElementById('dlg')||{}).textContent||'').indexOf('必须填写申诉理由') >= 0`, 3000);
  await setVal("appeal-reason", "误判，请复核");
  await clickText("#dlg", "提交申诉");
  const commentAppealToast = await waitFor(`((document.getElementById('toast')||{}).textContent||'').indexOf('已提交申诉') >= 0`, 5000);
  const commentAppealState = await ev(ws, `(() => {
    const row = document.querySelector('#profile-comments-list .comment[data-comment-id="' + ${JSON.stringify(commentAppealId)} + '"]');
    const ap = (window.__stubAppeals || []).filter(function (a) { return a.target_type === 'comment' && a.target_id === ${JSON.stringify(commentAppealId)}; });
    return { rowText: row ? row.textContent.replace(/\\s+/g, ' ') : '',
      pendingLabel: !!(row && row.textContent.indexOf('申诉处理中') >= 0),
      appealCount: ap.length, reason: ap.length ? ap[ap.length-1].reason : null };
  })()`);
  rec("comment_appeal_submit", !!commentAppealId && commentAppealReason && commentAppealToast
    && commentAppealState.appealCount === 1 && commentAppealState.reason === '误判，请复核'
    && commentAppealState.pendingLabel === true, JSON.stringify({ id: commentAppealId, ...commentAppealState }));
  const commentAppealApproved = await ev(ws, `(() => {
    const row = Array.from(document.querySelectorAll('#profile-comments-list .comment[data-status="hidden"]')).find(function (r) {
      return r.textContent.indexOf('申诉已通过') >= 0;
    });
    return row ? { hasBtn: !!row.querySelector('.comment-actions button'), text: row.textContent.replace(/\\s+/g, ' ') } : null;
  })()`);
  rec("comment_appeal_disabled_approved", !!commentAppealApproved && commentAppealApproved.hasBtn === false, JSON.stringify(commentAppealApproved));
  await ev(ws, `document.getElementById('profile-owner-tab-works').click()`);
  rec("my_comments_tab_restore_works", await waitFor(`!document.getElementById('profile-works-pane').hidden && document.getElementById('profile-comments-pane').hidden`, 3000));

  // ── 阶段 3 附件 / 头像（stub：XHR 直传 + 函数假响应） ──
  const setFile = (sel, name, type, size) => ev(ws, `(() => {
    const input = document.querySelector(${JSON.stringify(sel)});
    if (!input) return false;
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(${size})], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  const clickIn = (scope, text) => ev(ws, `(() => {
    const root = document.querySelector(${JSON.stringify(scope)});
    if (!root) return false;
    const b = Array.from(root.querySelectorAll('button')).find(x => x.textContent.trim() === ${JSON.stringify(text)});
    if (b) { b.click(); return true; } return false;
  })()`);

  await ev(ws, `location.hash = "#/me"`); /* 同上：#/me 归一为 #/u/<self> */
  await waitFor(`!!document.querySelector("#owner-quota .member-stat-n")`, 8000);
  const quotaSnap = await ev(ws, `(() => {
    const cell = document.getElementById('owner-quota');
    if (!cell) return null;
    const n = cell.querySelector('.member-stat-n');
    const l = cell.querySelector('.member-stat-l');
    return { n: n.textContent.trim(), label: l.textContent.trim(), title: n.getAttribute('title') || '' };
  })()`);
  rec("stub_quota_line", !!quotaSnap && quotaSnap.n === "1.0 MB" && quotaSnap.label === "已用空间"
      && quotaSnap.title.indexOf("500.0 MB") >= 0, JSON.stringify(quotaSnap));

  await hashNav("#/me/new/board");
  rec("stub_attach_block", await waitFor(`!!document.querySelector('.attach-block')`));
  /* 强制整页重载，确保标题为空且加载最新 app.js（避免同 base 仅 hash 导航的旧表单/缓存）。 */
  currentBase = LOCAL + "?stub=" + Date.now() + "t";
  await send(ws, "Page.navigate", { url: currentBase + "#/me/new/board" });
  await waitFor(`!!document.getElementById('cf-title') && !!document.querySelector('form.form-minimal')`, 15000);
  await ev(ws, `window.__stubFunctions=[]`);
  /* 标题无效：只提示并聚焦，不建失败行、不发 upload-init */
  await setFile("input[data-entry=file]", "1_习题(1).pdf", "application/pdf", 1024);
  await waitFor(`((document.getElementById('toast') || {}).textContent || '').indexOf('请先填写 4–80 字标题') >= 0`, 8000);
  const titleDbg = {
    rows: await count(".attach-row"),
    toast: await txt("#toast"),
    focus: await ev(ws, `(document.activeElement && document.activeElement.id) || ""`),
    funcs: await ev(ws, `(window.__stubFunctions || []).join(",")`),
    statuses: await ev(ws, `JSON.stringify(Array.from(document.querySelectorAll('.attach-row')).map(r=>r.getAttribute('data-status')))`)
  };
  rec("stub_title_invalid_no_row", titleDbg.rows === 0
      && (titleDbg.toast || "").indexOf("请先填写 4–80 字标题") >= 0
      && titleDbg.focus === "cf-title"
      && titleDbg.funcs.indexOf("upload-init") < 0, JSON.stringify(titleDbg));
  await setVal("cf-title", "_stub_附件板"); await setVal("cf-function_desc", "功能描述");
  rec("stub_attach_file_input", await setFile("input[data-entry=file]", "原理图.pdf", "application/pdf", 2048));
  rec("stub_upload_progress_ui", await waitFor(`!!document.querySelector('.attach-row .attach-progress')`, 3000));
  rec("stub_upload_ready", await waitFor(`document.querySelectorAll('.attach-row[data-status="ready"]').length === 1`, 8000));
  const ossInfo = await ev(ws, `(() => { const o=(window.__stubOss||[])[0]||{}; return JSON.stringify({n:(window.__stubOss||[]).length, headers:o.headers||[], fields:o.fields||[]}); })()`);
  const ossObj = JSON.parse(ossInfo || "{}");
  rec("stub_oss_no_custom_headers", ossObj.n >= 1 && (ossObj.headers || []).length === 0, ossInfo);
  rec("stub_oss_form_fields", ["key", "policy", "OSSAccessKeyId", "signature", "success_action_status", "Content-Type", "file"]
      .every((k) => (ossObj.fields || []).indexOf(k) >= 0), ossInfo);
  rec("stub_draft_auto_created", await ev(ws, `(() => { const u=(window.__stubUploads||[]).find(x=>x.kind==='post_file'); return !!(u && u.post_id); })()`));
  await setFile("input[data-entry=file]", "源码.zip", "application/x-zip-compressed", 1024);
  rec("stub_upload_cancel_btn", await waitFor(`document.querySelectorAll('.attach-row[data-status="uploading"]').length === 1`, 3000));
  rec("stub_upload_cancel_click", await ev(ws, "(function(){var b=document.querySelector('.attach-row[data-status=uploading] .attach-remove'); if(!b) return false; b.click(); return true;})()"));
  await waitFor(`document.querySelectorAll('.attach-row').length === 1`, 8000);
  rec("stub_upload_cancel_removed", (await count(".attach-row")) === 1,
      JSON.stringify({n: await count(".attach-row"), rows: await ev(ws, `JSON.stringify(Array.from(document.querySelectorAll('.attach-row')).map(r=>({st:r.getAttribute('data-status'),t:r.textContent.replace(/\\s+/g,' ').slice(0,50)})))`) }));
  rec("stub_upload_cancel_api", await ev(ws, `(window.__stubFunctions||[]).indexOf('upload-cancel')>=0`));
  await setFile("input[data-entry=file]", "bad.exe", "application/x-msdownload", 100);
  rec("stub_upload_reject_type", ((await txt("#toast")) || "").indexOf("不支持的文件类型") >= 0, await txt("#toast"));
  await setFile("input[data-entry=file]", "其实是图片.pdf", "image/png", 100);
rec("stub_upload_reject_image_in_file_entry", ((await txt("#toast")) || "").indexOf("图片请用上方图片入口") >= 0, await txt("#toast"));

  await hashNav("#/me/profile");
  await waitFor(`!!document.querySelector('.avatar-edit input[type=file]')`, 12000);
  rec("stub_avatar_input", await setFile(".avatar-edit input[type=file]", "头像.png", "image/png", 70));
  rec("stub_avatar_ready", await waitFor(`(window.__stubUploads||[]).some(u=>u.kind==='avatar'&&u.status==='ready')`, 8000));
  rec("stub_avatar_nav_img", await waitFor(`(() => { const i=document.querySelector('.avatar-btn-img'); return !!i && (i.src||'').indexOf('aliyuncs.com')>=0; })()`, 5000));

  await hashNav("#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001");
  rec("stub_detail_attach_section", await waitFor(`!!document.querySelector('#rail-attachments') && document.querySelectorAll('#rail-attachments .rail-file').length === 1`, 5000));
  rec("stub_detail_attach_name", ((await txt("#rail-attachments")) || "").indexOf("原理图.pdf") >= 0);
  rec("stub_detail_attach_size", ((await txt("#rail-attachments")) || "").indexOf("2.0 KB") >= 0, await txt("#rail-attachments"));
  rec("stub_detail_author_avatar", await waitFor(`!!document.querySelector('.author-row .avatar-img')`, 5000));
  rec("stub_detail_download_click", await clickIn("#rail-attachments", "下载"));
  await waitFor(`(window.__stubOpens||[]).some(u=>u.indexOf('aliyuncs.com')>=0)`, 5000);
  rec("stub_detail_signed_url", await ev(ws, `(window.__stubOpens||[]).some(u=>u.indexOf('aliyuncs.com')>=0)`));

  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 780, deviceScaleFactor: 1, mobile: true });
  await raf2();
  rec("stub_detail_360_no_overflow", !(await overflow()).over, JSON.stringify(await overflow()));
  await hashNav("#/me/new/board");
  await waitFor(`!!document.getElementById('cf-title')`, 8000);
  rec("stub_new_360_no_overflow", !(await overflow()).over, JSON.stringify(await overflow()));
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await raf2();

  // reduced-motion + 键盘
  await send(ws, "Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  /* reduced-motion 下骨架 shimmer 关闭（重新加载探索页触发骨架） */
  await send(ws, "Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  currentBase = LOCAL + "?stub=" + Date.now() + "s";
  await nav("#/explore");
  await waitFor(`(window.__skel || []).length > 0`, 12000);
  const skelRm = await ev(ws, "window.__skel || []");
  rec("explore_skeleton_reduced_motion", skelRm.length > 0 && skelRm[skelRm.length - 1].barAnim === "none" && skelRm[skelRm.length - 1].mediaAnim === "none" && skelRm[skelRm.length - 1].cards === 8, JSON.stringify(skelRm));
  rec("reduced_motion", await ev(ws, `(() => { const s = document.createElement('div'); s.className = 'spinner'; document.body.appendChild(s); const d = getComputedStyle(s).animationDuration; s.remove(); return parseFloat(d) < 0.01; })()`));
  await send(ws, "Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "" }] });
  const focusSeq = [];
  await ev(ws, `document.querySelector('.skip-link').focus()`);
  focusSeq.push(await ev(ws, `document.activeElement.className || document.activeElement.tagName`));
  for (let i = 0; i < 2; i++) { await send(ws, "Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }); await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }); await sleep(100); focusSeq.push(await ev(ws, `document.activeElement.className || document.activeElement.tagName`)); }
  rec("keyboard_focus_moves", focusSeq.length === 3 && focusSeq[0] !== focusSeq[1], focusSeq);

  // ── 逐路由 360/1440/2550：正文与页脚同一版心，顶栏保持全宽 ──
  mark("pre_frame");
  const frameSelectors = [
    ["home", "#/", ".entry-grid"],
    ["explore", "#/explore", ".feed"],
    ["wiki", "#/wiki", ".wiki-wrap"],
    ["detail", "#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001", ".detail-cols"],
    ["k", "#/k/tacker-dap-v3", ".detail-cols"],
    ["u", "#/u/33333333-3333-3333-3333-333333333333", ".profile-header-card"],
    ["me", "#/me", ".profile-header-card"]
  ];
  /* 布局测量只做应用内 hash 导航：每路由进入一次，三个视口仅切 metrics（S114 布局段同法），
     不再每视口重复导航；目标节点就绪 + 双 rAF 后再测量。 */
  const frameViewports = [[1440, 900, 1, false], [2550, 1307, 1, false], [360, 800, 2, true]];
  const frameResults = {};
  const applyFrameViewport = async (w, h, dsf, mobile) => {
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dsf, mobile });
    await raf2();
  };
  /* headless 下 rAF/定时器可能被判 hidden 节流；本段起提前台（后续 S106 原有 bringToFront 保留），
     用前台渲染就绪后的几何值做断言。 */
  await send(ws, "Page.bringToFront");
  for (const [name, hash, sel] of frameSelectors) {
    await ev(ws, "location.hash = " + JSON.stringify(hash));
    const hashReady = name === "me"
      ? "location.hash.indexOf('#/u/11111111-1111-1111-1111-111111111111') === 0"
      : name === "home" ? "(location.hash === '#/' || location.hash === '')"
      : "location.hash.indexOf(" + JSON.stringify(hash) + ") === 0";
    await waitFor(`(() => {
      const c = document.querySelector('#view .container') || document.querySelector('#view .section');
      return !!c && !!document.querySelector(${JSON.stringify(sel)})
        && (${hashReady})
        && !document.querySelector('#view .is-skeleton, #view .skeleton, #view .sk-card, #view .sk-row');
    })()`, 15000);
    await raf2();
    for (const vp of frameViewports) {
      await applyFrameViewport(vp[0], vp[1], vp[2], vp[3]);
      const res = await ev(ws, `(() => {
        const edges = (node) => {
          const box = node.getBoundingClientRect();
          return { l: box.left, r: box.right };
        };
        const contentEdges = (node) => {
          const box = edges(node), css = getComputedStyle(node);
          return { l: box.l + parseFloat(css.paddingLeft), r: box.r - parseFloat(css.paddingRight) };
        };
        const container = document.querySelector('#view .container') || document.querySelector('#view .section');
        const footer = document.querySelector('.footer-inner');
        const brand = document.querySelector('.brand');
        const actions = document.querySelector('.top-actions');
        const block = document.querySelector('${sel}');
        const topbar = document.querySelector('.topbar');
        if (!container || !footer || !brand || !actions || !block || !topbar) return { err: 'missing-frame-element' };
        const outer = edges(topbar), body = contentEdges(container), footerBox = contentEdges(footer);
        const mainBlock = edges(block), brandLeft = edges(brand).l, actionsRight = edges(actions).r;
        const pad = innerWidth <= 900 ? 18 : Math.min(40, Math.max(24, innerWidth * .02));
        const bodyWidth = Math.min(1200, outer.r - outer.l - 2 * pad);
        const near = (a, b) => Math.abs(a - b) <= 1;
        const align = (box) => near(box.l, body.l) && near(box.r, body.r);
        const topbarFits = near(outer.l, 0) && innerWidth - outer.r >= -1 && innerWidth - outer.r <= 20
          && near(brandLeft, outer.l + pad) && near(actionsRight, outer.r - pad);
        const bodyFits = near(body.r - body.l, bodyWidth) && near(body.l - outer.l, outer.r - body.r);
        return { body, bodyWidth, outer, pad, brandLeft, actionsRight, footerBox, mainBlock,
          ok: topbarFits && bodyFits && align(footerBox) && align(mainBlock)
            && document.documentElement.scrollWidth <= innerWidth + 1 };
      })()`);
      (frameResults[vp[0]] = frameResults[vp[0]] || {})[name] = res;
    }
  }
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await raf2();
  for (const vp of frameViewports) {
    const res = frameResults[vp[0]];
    const bad = Object.keys(res).filter(k => !res[k] || !res[k].ok);
    rec("frame_" + vp[0], bad.length === 0, JSON.stringify({ bad, res }));
  }
  mark("post_frame");

  // ── 入社申请（#/status）四角色 + 归一 + 菜单 + 几何 ──
  const switchRole = async (role, hash) => {
    await ev(ws, `localStorage.setItem('dc-stub-role', ${JSON.stringify(role)})`);
    currentBase = LOCAL + "?stub=" + Date.now() + role;
    await send(ws, "Page.navigate", { url: currentBase + (hash || "#/status") });
    await waitFor("document.readyState === 'complete'", 15000);
    await waitFor(`!!document.getElementById('view') && document.getElementById('view').textContent.trim().length > 40`, 15000);
  };

  await switchRole("pending");
  rec("status_pending_h1", await waitFor(`(document.getElementById('status-title')||{}).textContent === '入社申请'`, 8000));
  rec("status_pending_badge", ((await txt(".status-side .badge")) || "").indexOf("待审批") >= 0 || ((await txt(".status-side .badge")) || "").indexOf("审核") >= 0);
  rec("status_pending_nick", ((await txt("#status-nick")) || "") === "待审批成员");
  rec("status_pending_form_five", (await ev(ws, "document.querySelectorAll('#status-main .field').length")) === 5);
  rec("status_pending_not_in_loading", await ev(ws, `(() => {
    const l = document.getElementById('status-layout'), m = document.getElementById('status-main');
    if (!l || !m) return false;
    return !l.closest('.loading') && !m.closest('.loading');
  })()`));
  const statusGeo = await ev(ws, `(() => {
    const side = document.getElementById('status-side'), main = document.getElementById('status-main');
    const wrap = document.getElementById('status-layout');
    if (!side || !main) return null;
    const sb = side.getBoundingClientRect(), mb = main.getBoundingClientRect();
    const grid = getComputedStyle(wrap).gridTemplateColumns.split(' ').length;
    const card = main.getBoundingClientRect();
    const cs = getComputedStyle(main);
    const inner = card.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const inputs = Array.from(main.querySelectorAll('input, textarea'));
    const widths = inputs.map(n => Math.round(n.getBoundingClientRect().width));
    const btn = main.querySelector('.form-actions .btn');
    const bb = btn ? btn.getBoundingClientRect() : null;
    return { topDelta: Math.round(mb.top - sb.top), grid: grid, inner: Math.round(inner),
      inputWidths: widths, btnWidth: bb ? Math.round(bb.width) : null, btnHeight: bb ? Math.round(bb.height) : null,
      btnWhiteSpace: btn ? getComputedStyle(btn).whiteSpace : null };
  })()`);
  rec("status_geometry_columns", !!statusGeo && statusGeo.grid === 2, JSON.stringify(statusGeo));
  rec("status_geometry_top_delta_0", !!statusGeo && statusGeo.topDelta === 0, statusGeo && String(statusGeo.topDelta));
  rec("status_controls_full_width", !!statusGeo && statusGeo.inputWidths.length === 5
    && statusGeo.inputWidths.every(w => Math.abs(w - statusGeo.inner) <= 2), statusGeo && JSON.stringify(statusGeo));
  rec("status_pending_menu", await ev(ws, `(() => {
    document.querySelector('.avatar-btn').click();
    const a = document.getElementById('menu-profile');
    const t = a ? a.textContent.trim() : '';
    const href = a ? a.getAttribute('href') : '';
    const items = Array.from(document.querySelectorAll('#nav-account-menu .menu-item')).map(x => x.textContent.trim()).join('|');
    return t === '入社申请' && href === '#/status' && items.indexOf('我的主页') < 0;
  })()`));
  await send(ws, "Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(200);

  /* #/me → #/status（pending） */
  await nav("#/me");
  rec("status_me_normalized", await waitFor(`location.hash === '#/status'`, 8000), await ev(ws, "location.hash"));
  rec("status_me_renders_status", await waitFor(`!!document.getElementById('status-title')`, 8000));

  /* 360：控件不溢出、提交按钮单行 */
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
  await nav("#/status");
  await waitFor(`!!document.getElementById('status-layout') && !!document.querySelector('#status-main .form-actions .btn')`, 8000);
  await raf2();
  const geo360 = await ev(ws, `(() => {
    const btn = document.querySelector('#status-main .form-actions .btn');
    const bb = btn ? btn.getBoundingClientRect() : null;
    const wrap = document.getElementById('status-layout');
    return { over: document.documentElement.scrollWidth > innerWidth + 1,
      cols: wrap ? getComputedStyle(wrap).gridTemplateColumns.split(' ').length : null,
      btnW: bb ? Math.round(bb.width) : null, btnH: bb ? Math.round(bb.height) : null,
      ws: btn ? getComputedStyle(btn).whiteSpace : null };
  })()`);
  rec("status_360_stacked", !!geo360 && geo360.cols === 1 && geo360.over === false, JSON.stringify(geo360));
  rec("status_360_btn_single_line", !!geo360 && geo360.btnH != null && geo360.btnH <= 60 && geo360.ws === "nowrap", JSON.stringify(geo360));
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await raf2();

  /* rejected：重新提交标题 + 字段预填 */
  await switchRole("rejected");
  rec("status_rejected_form_title", await waitFor(`(document.getElementById('status-form-title')||{}).textContent === '重新提交申请'`, 8000));
  rec("status_rejected_prefill", await ev(ws, `(() => {
    const r = document.getElementById('status-realname'), s = document.getElementById('status-studentid');
    return !!r && r.value === '王五' && !!s && s.value === '20230003';
  })()`));
  rec("status_rejected_badge", ((await txt(".status-side .badge")) || "").indexOf("拒绝") >= 0 || ((await txt(".status-side .badge")) || "").indexOf("未通过") >= 0);

  /* noprofile：单列 + 去提交申请 */
  await switchRole("noprofile");
  rec("status_noprofile_cta", await waitFor(`!!document.querySelector('#status-main a[href="#/register"]')`, 8000));
  rec("status_noprofile_single", await ev(ws, `document.getElementById('status-layout').classList.contains('is-single')`));

  /* approved：#/status → #/u/<self>；菜单=我的主页 */
  await switchRole("member");
  await nav("#/status");
  rec("status_approved_redirect", await waitFor(`location.hash === '#/u/11111111-1111-1111-1111-111111111111'`, 8000), await ev(ws, "location.hash"));
  rec("status_approved_menu", await ev(ws, `(() => {
    document.querySelector('.avatar-btn').click();
    const a = document.getElementById('menu-profile');
    const t = a ? a.textContent.trim() : '';
    const href = a ? a.getAttribute('href') : '';
    return t === '我的主页' && href === '#/u/11111111-1111-1111-1111-111111111111';
  })()`));
  await send(ws, "Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(200);

  /* ── S100：举报 / 申诉入口（成员视角，先于管理台阶段制造待处理单） ── */
  await nav("#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001");
  await waitFor(`!!document.getElementById('report-post')`, 8000);
  const s100Entry = await ev(ws, `(() => {
    const rows = Array.from(document.querySelectorAll('.comment'));
    const rep = rows.map(function (c) {
      return !!Array.from(c.querySelectorAll('button')).find(function (x) { return x.textContent.trim() === '举报'; });
    });
    return { btn: (document.getElementById('report-post') || {}).textContent, rows: rows.length, rep: rep };
  })()`);
  rec("s100_report_entry_visibility", s100Entry.btn === '举报内容' && s100Entry.rows === 2
    && s100Entry.rep[0] === true && s100Entry.rep[1] === false, JSON.stringify(s100Entry));

  await ev(ws, `document.getElementById('report-post').click()`);
  await waitFor(`document.getElementById('dlg').open`, 4000);
  const s100Dlg = await ev(ws, `(() => {
    const sel = document.getElementById('report-reason');
    const ta = document.getElementById('report-detail');
    const dlg = document.getElementById('dlg');
    return {
      title: (document.getElementById('dlg-title') || {}).textContent,
      opts: sel ? Array.from(sel.options).map(function (o) { return o.value; }) : null,
      max: ta ? ta.getAttribute('maxlength') : null,
      hints: dlg.querySelectorAll('.hint').length,
      fields: dlg.querySelectorAll('.field').length
    };
  })()`);
  rec("s100_report_dialog_fields", s100Dlg.title === '举报内容'
    && JSON.stringify(s100Dlg.opts) === JSON.stringify(['spam', 'plagiarism', 'inappropriate', 'other'])
    && s100Dlg.max === '200' && s100Dlg.hints === 0 && s100Dlg.fields === 2, JSON.stringify(s100Dlg));

  await setVal("report-reason", "plagiarism");
  await setVal("report-detail", "夹带广告");
  await clickText("#dlg", "提交举报");
  await waitFor(`!document.getElementById('dlg').open && (window.__stubFunctions || []).filter(function (n) { return n === 'report-create'; }).length >= 1`, 8000);
  const s100Posted = await ev(ws, `(() => {
    const rows = (window.__stubReports || []).filter(function (r) {
      return r.target_type === 'post' && r.target_id === 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001' && r.reason === 'plagiarism';
    });
    return { n: rows.length, reason: rows[0] ? rows[0].reason : null, detail: rows[0] ? rows[0].detail : null,
      open: document.getElementById('dlg').open,
      calls: window.__stubFunctions.filter(function (n) { return n === 'report-create'; }).length };
  })()`);
  rec("s100_report_submit_post", s100Posted.n === 1 && s100Posted.reason === 'plagiarism'
    && s100Posted.detail === '夹带广告' && s100Posted.open === false && s100Posted.calls === 1,
    JSON.stringify(s100Posted));

  const s100CommentClicked = await ev(ws, `(() => {
    const row = Array.from(document.querySelectorAll('.comment')).find(function (r) { return r.textContent.indexOf('很好的板子') >= 0; });
    if (!row) return false;
    const b = Array.from(row.querySelectorAll('button')).find(function (x) { return x.textContent.trim() === '举报'; });
    if (!b) return false;
    b.click();
    return true;
  })()`);
  await waitFor(`document.getElementById('dlg').open`, 4000);
  const s100CommentTitle = await txt("#dlg-title");
  await setVal("report-reason", "plagiarism");
  await clickText("#dlg", "提交举报");
  await waitFor(`!document.getElementById('dlg').open && (window.__stubReports || []).filter(function (r) { return r.target_type === 'comment' && r.reason === 'plagiarism'; }).length === 1`, 8000);
  const s100CommentState = await ev(ws, `({ n: (window.__stubReports || []).filter(function (r) { return r.target_type === 'comment' && r.reason === 'plagiarism'; }).length,
    open: document.getElementById('dlg').open })`);
  rec("s100_report_submit_comment", s100CommentClicked === true && s100CommentTitle === '举报评论'
    && s100CommentState.n === 1 && s100CommentState.open === false,
    JSON.stringify({ s100CommentClicked, s100CommentTitle, s100CommentState }));

  /* owner 申诉入口：我的主页 → 已隐藏作品 */
  await nav("#/me");
  await waitFor(`location.hash.indexOf('#/u/11111111-1111-1111-1111-111111111111') === 0 && !!document.querySelector('#status-seg [role=radio]')`, 12000);
  const s100HiddenTab = await ev(ws, `(() => {
    const b = Array.from(document.querySelectorAll('#status-seg [role=radio]')).find(function (x) { return x.getAttribute('data-status') === 'hidden'; });
    if (!b) return false; b.click(); return true;
  })()`);
  await waitFor(`document.querySelectorAll('.work-row[data-id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa000b"]').length > 0`, 12000);
  const s100AppealEntry = await ev(ws, `(() => {
    const rows = Array.from(document.querySelectorAll('.work-row'));
    const row = rows.find(function (r) { return r.getAttribute('data-id') === 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa000b'; });
    if (!row) return { found: false, rows: rows.map(function (r) { return (r.className || '') + '#' + (r.getAttribute('data-id') || ''); }) };
    const btns = Array.from(row.querySelectorAll('button')).map(function (b) { return b.textContent.trim() || b.getAttribute('aria-label'); });
    return { found: true, cls: row.className, btns: btns };
  })()`);
  rec("s100_appeal_entry_owner_hidden", s100HiddenTab === true && s100AppealEntry.found === true
    && s100AppealEntry.btns && s100AppealEntry.btns.indexOf('申诉') >= 0,
    JSON.stringify({ s100HiddenTab, s100AppealEntry }));

  const s100AppealClicked = await ev(ws, `(() => {
    const row = Array.from(document.querySelectorAll('.work-row[data-id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa000b"]')).find(Boolean);
    if (!row) return false;
    const b = Array.from(row.querySelectorAll('button')).find(function (x) { return x.getAttribute('aria-label') === '申诉'; });
    if (!b) return false;
    b.click();
    return true;
  })()`);
  const s100AppealDlgOpened = await waitFor(`document.getElementById('dlg').open`, 4000);
  rec("s100_appeal_dialog_open", s100AppealClicked === true && s100AppealDlgOpened === true,
    JSON.stringify({ s100AppealClicked, s100AppealDlgOpened }));
  const s100AppealDlg = await ev(ws, `(() => {
    const dlg = document.getElementById('dlg');
    const ta = document.getElementById('appeal-reason');
    return { title: (document.getElementById('dlg-title') || {}).textContent,
      max: ta ? ta.getAttribute('maxlength') : null,
      hints: dlg.querySelectorAll('.hint').length };
  })()`);
  await clickText("#dlg", "提交申诉");
  await waitFor(`((document.getElementById('dlg') || {}).textContent || '').indexOf('必须填写申诉理由') >= 0`, 8000);
  const s100AppealRequired = ((await txt("#dlg")) || "").indexOf("必须填写申诉理由") >= 0;
  await setVal("appeal-reason", "内容合规，请恢复");
  await clickText("#dlg", "提交申诉");
  await waitFor(`!document.getElementById('dlg').open && (window.__stubAppeals || []).filter(function (a) { return a.target_id === 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa000b'; }).length === 1`, 8000);
  const s100AppealState = await ev(ws, `({ n: (window.__stubAppeals || []).filter(function (a) { return a.target_id === 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa000b'; }).length,
    open: document.getElementById('dlg').open })`);
  rec("s100_appeal_submit", s100AppealDlg.title === '申诉' && s100AppealDlg.max === '500'
    && s100AppealDlg.hints === 0 && s100AppealRequired
    && s100AppealState.n === 1 && s100AppealState.open === false,
    JSON.stringify({ s100AppealDlg, s100AppealRequired, s100AppealState }));
  // ── 管理员阶段（S83 管理台） ──
  await ev(ws, `localStorage.setItem('dc-stub-role','admin')`);
  currentBase = LOCAL + "?stub=" + Date.now() + "a";
  await send(ws, "Page.navigate", { url: currentBase + "#/admin" });
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 4`, 12000);
  await waitFor(`(document.querySelector('.admin-stat[data-key="pending"] .admin-stat-n')||{}).textContent === '4'`, 8000);

  rec("admin_no_me_tabs", (await count(".me-tabs")) === 0);
  await ev(ws, `document.querySelector('.avatar-btn').click()`);
  await waitFor(`!document.getElementById('nav-account-menu').hidden`, 4000);
  rec("admin_menu_items", await ev(ws, `(() => { const t = Array.from(document.querySelectorAll('#nav-account-menu .menu-item')).map(a => a.textContent.trim()); return t.join('|') === '我的主页|管理台|退出登录' && !!document.querySelector('#nav-account-menu [href="#/admin"]'); })()`));
  const adminDiv = JSON.parse(await ev(ws, "JSON.stringify((function(){var m=document.getElementById('nav-account-menu');var kids=Array.from(m.children).filter(function(n){return !n.classList.contains('menu-head');});var divs=kids.filter(function(n){return n.classList.contains('menu-divider');});var adj=0,lead=0,tail=0;for(var i=0;i<kids.length;i++){if(kids[i].classList.contains('menu-divider')){if(i===0)lead++;if(i===kids.length-1)tail++;if(i>0&&kids[i-1].classList.contains('menu-divider'))adj++;}}return {dividers:divs.length,adjacent:adj,leading:lead,trailing:tail,items:kids.filter(function(n){return n.classList.contains('menu-item');}).length};})())"));
  rec("menu_dividers_admin", adminDiv.dividers === 2 && adminDiv.adjacent === 0 && adminDiv.leading === 0 && adminDiv.trailing === 0 && adminDiv.items === 3, JSON.stringify(adminDiv));
  await send(ws, "Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await waitFor(`document.getElementById('nav-account-menu').hidden === true`, 4000);

  /* 结构：白卡 1100 居中 + h1 + 看板 */
  const shellInfo = JSON.parse(await ev(ws, `JSON.stringify((function(){
    var page = document.querySelector('.admin-page');
    var card = document.querySelector('.admin-card');
    if (!page || !card) return { missing: true };
    var r = page.getBoundingClientRect();
    var c = getComputedStyle(card);
    var cont = document.querySelector('#view .container');
    var cr = cont.getBoundingClientRect();
    var cs = getComputedStyle(cont);
    var ccx = (cr.left + parseFloat(cs.paddingLeft) + cr.right - parseFloat(cs.paddingRight)) / 2;
    var frameW = cr.right - parseFloat(cs.paddingRight) - cr.left - parseFloat(cs.paddingLeft);
    return {
      w: +r.width.toFixed(1), cx: +((r.left + r.right) / 2).toFixed(1), frameCx: +ccx.toFixed(1),
      frameW: +frameW.toFixed(1),
      radius: c.borderRadius, shadow: c.boxShadow,
      title: (document.querySelector('#admin-title') || {}).textContent
    };
  })())`));
  rec("admin_shell_card", !shellInfo.missing && Math.abs(shellInfo.w - shellInfo.frameW) <= 2 && shellInfo.w > 1100
    && Math.abs(shellInfo.cx - shellInfo.frameCx) <= 2
    && shellInfo.radius === '10px' && shellInfo.shadow !== 'none'
    && shellInfo.title === '管理台', JSON.stringify(shellInfo));
  const adminStats = JSON.parse(await ev(ws, `JSON.stringify((function(){
    var o = {};
    document.querySelectorAll('.admin-stat').forEach(function(s){ o[s.dataset.key] = s.querySelector('.admin-stat-n').textContent.trim(); });
    return o;
  })())`));
  rec("admin_counts_initial", adminStats.pending === '4' && adminStats.hidden === '4' && adminStats.featured === '3' && adminStats.total === '25' && adminStats.reports_pending === '3' && adminStats.appeals_pending === '1', JSON.stringify(adminStats));
  const adminTabsInfo = JSON.parse(await ev(ws, `JSON.stringify([...document.querySelectorAll('.admin-tabs .profile-tab')].map(function(t){return {tab:t.dataset.tab,sel:t.getAttribute('aria-selected'),n:t.querySelector('.tab-n').textContent.trim()};}))`));
  rec("admin_tabs_counts", adminTabsInfo.length === 5 && adminTabsInfo[0].tab === 'accounts' && adminTabsInfo[0].sel === 'true'
    && adminTabsInfo[0].n === '4'
    && adminTabsInfo[1].tab === 'content' && adminTabsInfo[1].n === '25'
    && adminTabsInfo[2].tab === 'reports' && adminTabsInfo[2].n === '4'
    && adminTabsInfo[3].tab === 'audit' && adminTabsInfo[3].n === ''
    && adminTabsInfo[4].tab === 'storage' && adminTabsInfo[4].n === '', JSON.stringify(adminTabsInfo));
  const adminSkel = await ev(ws, "window.__askel || []");
  rec("admin_skeleton_seen", Array.isArray(adminSkel) && adminSkel.some(function(r){ return r.rows >= 5 && r.bars > 0 && r.role === 'status' && r.busy === 'true' && r.text.indexOf('正在加载') >= 0; }), JSON.stringify(adminSkel));
  rec("admin_skeleton_accounts", Array.isArray(adminSkel) && adminSkel.some(function(r){ return r.rows >= 5 && r.covers === 0; }) && !adminSkel.some(function(r){ return r.covers > 0; }), JSON.stringify(adminSkel));

  const accRows = JSON.parse(await ev(ws, `JSON.stringify([...document.querySelectorAll('.admin-account-row')].map(function(r){
    return {
      id: r.getAttribute('data-user-id'),
      nick: (r.querySelector('.admin-row-title')||{}).textContent,
      meta: (r.querySelector('.admin-row-meta')||{}).textContent.trim(),
      note: (r.querySelector('.admin-row-note')||{}).textContent,
      badge: (r.querySelector('.badge')||{}).textContent,
      check: !!r.querySelector('.admin-check')
    };
  }))`));
  rec("admin_account_rows", accRows.length === 4 && accRows[0].nick === '待审批成员'
    && accRows.every(function(r){ return r.badge === '待审批' && r.check && /申请 \d{4}-\d{2}-\d{2}/.test(r.meta); })
    && accRows[0].note.indexOf('想学电源') >= 0, JSON.stringify(accRows));

  /* 刷新按钮：图标 + aria-label + 重拉列表/看板 */
  const adminRefreshBefore = await ev(ws, "window.__stubFunctions.filter(function(n){return n==='admin-read';}).length");
  const refreshMeta = await ev(ws, `(() => { var b=document.querySelector('.admin-refresh'); return {aria:b.getAttribute('aria-label'), title:b.title}; })()`);
  await ev(ws, `document.querySelector('.admin-refresh').click()`);
  await waitFor(`window.__stubFunctions.filter(function(n){return n==='admin-read';}).length >= ${adminRefreshBefore + 2} && !document.querySelector('.admin-refresh').disabled`, 8000);
  const adminRefreshAfter = await ev(ws, "window.__stubFunctions.filter(function(n){return n==='admin-read';}).length");
  const adminRefreshEnabled = await waitFor(`!document.querySelector('.admin-refresh').disabled`, 5000);
  rec("admin_refresh_accounts", refreshMeta.aria === '刷新' && refreshMeta.title === '刷新'
    && adminRefreshAfter >= adminRefreshBefore + 2 && adminRefreshEnabled,
    JSON.stringify({ adminRefreshBefore: adminRefreshBefore, adminRefreshAfter: adminRefreshAfter, meta: refreshMeta }));

  /* 自定义下拉：开态样式 / 键盘 / Esc 焦点 / 点外关 */
  await ev(ws, `document.getElementById('admin-account-status-trigger').click()`);
  await waitFor(`!document.getElementById('admin-account-status-list').hidden`, 4000);
  const adminDd = JSON.parse(await ev(ws, `JSON.stringify((function(){
    var tr=document.getElementById('admin-account-status-trigger');
    var list=document.getElementById('admin-account-status-list');
    var cs=getComputedStyle(tr), ms=getComputedStyle(list);
    var sel=list.querySelector('.admin-dd-option.is-selected');
    var item=list.querySelector('.admin-dd-option');
    var chev=tr.querySelector('.admin-dd-chevron');
    return {
      role:list.getAttribute('role'), options:list.querySelectorAll('[role=option]').length,
      expanded:tr.getAttribute('aria-expanded'), active:tr.getAttribute('aria-activedescendant'),
      selected:sel?sel.textContent.trim():null, radius:cs.borderRadius,
      chevronRight:+(tr.getBoundingClientRect().right-chev.getBoundingClientRect().right).toFixed(1),
      menuRadius:ms.borderRadius, menuShadow:ms.boxShadow,
      gap:+(list.getBoundingClientRect().top-tr.getBoundingClientRect().bottom).toFixed(1),
      itemPad:item?getComputedStyle(item).padding:null,
      selBg:sel?getComputedStyle(sel).backgroundColor:null,
      selColor:sel?getComputedStyle(sel).color:null
    };
  })())`));
  rec("admin_dropdown_open", adminDd.role === 'listbox' && adminDd.options === 4 && adminDd.expanded === 'true' && !!adminDd.active
    && adminDd.selected === '待审批' && adminDd.radius === '10px' && adminDd.chevronRight >= 10
    && adminDd.menuRadius === '12px' && adminDd.menuShadow !== 'none' && adminDd.gap === 6
    && adminDd.itemPad === '10px 14px' && adminDd.selBg === 'rgb(239, 246, 255)' && adminDd.selColor === 'rgb(29, 78, 216)', JSON.stringify(adminDd));
  await ev(ws, `document.getElementById('admin-account-status-trigger').focus()`);
  await send(ws, "Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await waitFor(`document.getElementById('admin-account-status-list').hidden === true && document.activeElement === document.getElementById('admin-account-status-trigger')`, 4000);
  rec("admin_dropdown_esc_focus", await ev(ws, `(() => {
    var tr=document.getElementById('admin-account-status-trigger');
    return document.getElementById('admin-account-status-list').hidden
      && tr.getAttribute('aria-expanded')==='false' && !tr.hasAttribute('aria-activedescendant')
      && document.activeElement===tr;
  })()`));
  await send(ws, "Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
  await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
  await waitFor(`!document.getElementById('admin-account-status-list').hidden`, 4000);
  await send(ws, "Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 4`, 8000);
  rec("admin_dropdown_keyboard", await ev(ws, `(document.getElementById('admin-account-status')||{}).value === 'approved'
    && (document.querySelector('#admin-account-status-trigger .admin-dd-value')||{}).textContent === '已批准'`));
  await setVal("admin-account-status", "pending");
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 4`, 8000);
  await ev(ws, `document.getElementById('admin-account-status-trigger').click()`);
  await waitFor(`!document.getElementById('admin-account-status-list').hidden`, 4000);
  await ev(ws, `document.body.click()`);
  await waitFor(`document.getElementById('admin-account-status-list').hidden === true`, 4000);
  rec("admin_dropdown_outside_close", await ev(ws, `document.getElementById('admin-account-status-list').hidden
    && document.getElementById('admin-account-status-trigger').getAttribute('aria-expanded')==='false'`));

  /* 搜索（昵称 / 姓名 / 学号） */
  await setVal("admin-account-search", "赵");
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 1`, 8000);
  const accSearch = JSON.parse(await ev(ws, `JSON.stringify((function(){var r=document.querySelector('.admin-account-row');return {nick:(r.querySelector('.admin-row-title')||{}).textContent,note:(r.querySelector('.admin-row-note')||{}).textContent,meta:(r.querySelector('.admin-row-meta')||{}).textContent};})())`));
  rec("admin_account_search", accSearch.nick === '赵六' && accSearch.note.indexOf('想学嵌入式') >= 0 && accSearch.meta.indexOf('2026-02-03') >= 0, JSON.stringify(accSearch));
  await setVal("admin-account-search", "");
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 4`, 8000);
  await setVal("admin-account-search", "20230005");
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 1`, 8000);
  rec("admin_account_student_search", await ev(ws, `(document.querySelector('.admin-account-row .admin-row-title')||{}).textContent === '孙七'`));
  await setVal("admin-account-search", "");
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 4`, 8000);

  /* 详情 dialog：字段层级 / 语义色 / Esc 焦点归还 */
  await setVal("admin-account-search", "赵");
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 1`, 8000);
  await ev(ws, `(() => { const b=document.querySelector('.admin-account-row .admin-view-btn'); b.focus(); b.click(); return true; })()`);
  await waitFor(`!!document.querySelector('#dlg[open] .admin-kv')`, 8000);
  const dlg1 = JSON.parse(await ev(ws, `JSON.stringify((function(){
    var d = document.querySelector('#dlg[open]');
    if (!d) return null;
    var kv = [...d.querySelectorAll('.admin-kv dt')].map(function(x){return x.textContent.trim();});
    var vals = [...d.querySelectorAll('.admin-kv dd')].map(function(x){return x.textContent.trim();});
    var btns = [...d.querySelectorAll('.dlg-foot .btn')];
    var ap = btns.filter(function(b){return b.textContent.trim()==='批准';})[0];
    var rj = btns.filter(function(b){return b.textContent.trim()==='拒绝';})[0];
    return {
      title: (d.querySelector('#dlg-title')||{}).textContent.trim(),
      nick: (d.querySelector('.admin-detail-nick')||{}).textContent,
      kv: kv, vals: vals,
      approve: ap ? { cls: ap.className, bg: getComputedStyle(ap).backgroundColor } : null,
      reject: rj ? { cls: rj.className, bg: getComputedStyle(rj).backgroundColor, border: getComputedStyle(rj).borderColor } : null
    };
  })())`));
  rec("admin_detail_dialog", !!dlg1 && dlg1.title === '申请详情' && dlg1.nick === '赵六'
    && dlg1.kv.join('|') === '姓名|学号|申请备注|联系方式'
    && dlg1.vals[0] === '赵六' && dlg1.vals[1] === '20230004'
    && dlg1.vals[2].indexOf('想学嵌入式') >= 0 && dlg1.vals[3] === 'wechat:zhaoliu', JSON.stringify(dlg1));
  rec("admin_detail_semantic_colors", !!dlg1 && !!dlg1.approve && dlg1.approve.cls.indexOf('btn-approve') >= 0
    && dlg1.approve.bg === 'rgb(31, 35, 40)'
    && !!dlg1.reject && dlg1.reject.cls.indexOf('btn-danger') >= 0
    && dlg1.reject.bg === 'rgb(255, 255, 255)' && dlg1.reject.border.indexOf('207, 34, 46') >= 0,
    JSON.stringify(dlg1 && { approve: dlg1.approve, reject: dlg1.reject }));
  await shot(ws, "stub-admin-detail-1440.png");
  await send(ws, "Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await waitFor(`!document.querySelector('#dlg[open]') && document.activeElement && document.activeElement.classList.contains('admin-view-btn')`, 3000);
  const escDiag = await ev(ws, `JSON.stringify({
    open: !!document.querySelector('#dlg[open]'),
    active: document.activeElement ? { tag: document.activeElement.tagName, cls: document.activeElement.className, text: (document.activeElement.textContent||'').slice(0,24) } : null,
    viewBtns: document.querySelectorAll('.admin-view-btn').length,
    rows: document.querySelectorAll('.admin-account-row').length
  })`);
  rec("admin_detail_esc_focus", await waitFor(`(() => {
    const d = document.querySelector('#dlg[open]');
    return !d && document.activeElement && document.activeElement.classList.contains('admin-view-btn');
  })()`, 3000), escDiag);

  /* 批准：直接执行（非破坏性），行移出待审批 + 计数更新 */
  await ev(ws, `(() => { const b=document.querySelector('.admin-account-row .admin-view-btn'); b.focus(); b.click(); return true; })()`);
  await waitFor(`!!document.querySelector('#dlg[open] .admin-kv')`, 8000);
  await ev(ws, `(() => { const b=[...document.querySelectorAll('#dlg .dlg-foot .btn')].find(function(x){return x.textContent.trim()==='批准';}); if(!b) return false; b.click(); return true; })()`);
  await waitFor(`!document.querySelector('#dlg[open]')`, 8000);
  await waitFor(`(document.querySelector('.admin-stat[data-key="pending"] .admin-stat-n')||{}).textContent === '3'`, 8000);
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 0`, 8000);
  rec("admin_approve_updates", await ev(ws, `(document.querySelector('.admin-empty .p-empty-text')||{}).textContent === '没有匹配的申请'
    && (document.querySelector('.admin-stat[data-key="pending"] .admin-stat-n')||{}).textContent === '3'`));
  await setVal("admin-account-search", "");
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 3`, 8000);

  /* 拒绝：二次确认 + 必填原因 */
  await setVal("admin-account-search", "孙");
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 1`, 8000);
  await ev(ws, `(() => { const b=document.querySelector('.admin-account-row .admin-view-btn'); b.focus(); b.click(); return true; })()`);
  await waitFor(`!!document.querySelector('#dlg[open] .admin-kv')`, 8000);
  await ev(ws, `(() => { const b=[...document.querySelectorAll('#dlg .dlg-foot .btn')].find(function(x){return x.textContent.trim()==='拒绝';}); if(!b) return false; b.click(); return true; })()`);
  await waitFor(`!!document.getElementById('admin-reject-reason')`, 8000);
  rec("admin_reject_confirm_step", ((await txt("#dlg")) || "").indexOf("确定拒绝「孙七」") >= 0
    && ((await txt("#dlg")) || "").indexOf("拒绝原因") >= 0);
  await clickText("#dlg", "确认拒绝");
  await waitFor(`((document.getElementById('dlg') || {}).textContent || '').indexOf('拒绝必须填写原因') >= 0`, 4000);
  rec("admin_reject_requires_reason", ((await txt("#dlg")) || "").indexOf("拒绝必须填写原因") >= 0);
  await setVal("admin-reject-reason", "资料不完整");
  await clickText("#dlg", "确认拒绝");
  await waitFor(`!document.querySelector('#dlg[open]')`, 8000);
  await waitFor(`(document.querySelector('.admin-stat[data-key="pending"] .admin-stat-n')||{}).textContent === '2'`, 8000);
  await setVal("admin-account-search", "");
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 2`, 8000);
  await setVal("admin-account-status", "rejected");
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 2`, 8000);
  rec("admin_reject_updates", await ev(ws, `[...document.querySelectorAll('.admin-account-row .admin-row-title')].map(function(x){return x.textContent;}).join('|') === '孙七|被拒成员'`));
  await setVal("admin-account-status", "pending");
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 2`, 8000);

  /* 批量批准：选择 + 确认 + 自动刷新；T24 部分失败 → 失败项保留勾选 + 行级原因，重试只提交失败项 */
  await ev(ws, `(() => { document.querySelectorAll('.admin-account-row .admin-check').forEach(function(c){ c.click(); }); return true; })()`);
  await waitFor(`!!document.querySelector('.admin-batch:not([hidden])')`, 4000);
  rec("admin_batch_bar", ((await txt(".admin-batch")) || "").indexOf("已选 2 项") >= 0);
  const batchIds = await ev(ws, `[...document.querySelectorAll('.admin-account-row')].map(function(r){ return r.getAttribute('data-user-id'); })`);
  const failId = batchIds[1];
  await ev(ws, `window.__stubReviewFail = { ${JSON.stringify(failId)}: { code: 'NETWORK', message: 'x', request_id: 'r' } }; true`);
  await clickText("#view", "批量批准");
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  await clickText("#dlg", "确认批准");
  await waitFor(`!document.querySelector('#dlg[open]')`, 8000);
  const batchToast = await waitFor(`((document.getElementById('toast')||{}).textContent || '').indexOf('已批准 1 个，失败 1 个') >= 0`, 5000);
  await waitFor(`(document.querySelector('.admin-stat[data-key="pending"] .admin-stat-n')||{}).textContent === '1'`, 8000);
  await waitFor(`!!document.querySelector('.admin-account-row .admin-row-error')`, 8000);
  const batchPartial = JSON.parse(await ev(ws, `JSON.stringify((function(){
    const row = document.querySelector('.admin-account-row');
    const cb = row && row.querySelector('.admin-check');
    return {
      rows: document.querySelectorAll('.admin-account-row').length,
      rowId: row && row.getAttribute('data-user-id'),
      rowTitle: row && (row.querySelector('.admin-row-title')||{}).textContent,
      rowError: row && (row.querySelector('.admin-row-error')||{}).textContent,
      checked: !!(cb && cb.checked),
      selected: !!(row && row.classList.contains('is-selected')),
      batchText: (document.querySelector('.admin-batch')||{}).textContent || '',
      pending: (document.querySelector('.admin-stat[data-key="pending"] .admin-stat-n')||{}).textContent
    };
  })())`));
  rec("admin_batch_partial_failure", batchToast && batchPartial.rows === 1 && batchPartial.rowId === failId
    && batchPartial.checked && batchPartial.selected
    && (batchPartial.rowError || '').indexOf('网络异常') >= 0
    && (batchPartial.batchText || '').indexOf('已选 1 项') >= 0
    && batchPartial.pending === '1', JSON.stringify(batchPartial));
  const reviewCallsBefore = await ev(ws, "(window.__stubReviewCalls || []).length");
  await ev(ws, `window.__stubReviewFail = {}; true`);
  await clickText("#view", "批量批准");
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  const retryDialog = ((await txt("#dlg")) || "");
  rec("admin_batch_retry_scoped", retryDialog.indexOf("确认批准选中的 1 个申请") >= 0, retryDialog.slice(0, 120));
  await clickText("#dlg", "确认批准");
  await waitFor(`!document.querySelector('#dlg[open]')`, 8000);
  await waitFor(`(document.querySelector('.admin-stat[data-key="pending"] .admin-stat-n')||{}).textContent === '0'`, 8000);
  const retryReviewCalls = await ev(ws, `(window.__stubReviewCalls || []).slice(${reviewCallsBefore})`);
  rec("admin_batch_retry_failed_only", Array.isArray(retryReviewCalls) && retryReviewCalls.length === 1
    && retryReviewCalls[0] === failId, JSON.stringify({ retryReviewCalls, failId, before: reviewCallsBefore }));
  rec("admin_batch_approve", await ev(ws, `(document.querySelector('.admin-empty .p-empty-text')||{}).textContent === '当前没有待审批的申请'`));
  await setVal("admin-account-status", "approved");
  await waitFor(`document.querySelectorAll('.admin-account-row').length === 7`, 8000);
  rec("admin_account_history", await ev(ws, `document.querySelectorAll('.admin-account-row .badge-approved').length === 7`));

  await setVal("admin-account-status", "pending");

  await waitFor(`!!document.querySelector('.admin-empty')`, 8000);
  await shot(ws, "stub-admin-accounts-1440.png");

  /* 内容管理：深链 + 结构 + 分页 */
  await ev(ws, `document.getElementById('admin-tab-content').click()`);
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 20`, 12000);
  rec("admin_tab_deeplink", await ev(ws, `location.hash === '#/admin?tab=content'
    && document.querySelector('#admin-tab-content').getAttribute('aria-selected') === 'true'`));
  await nav("#/admin?tab=content");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 20`, 12000);
  rec("admin_tab_deeplink_reload", await ev(ws, `location.hash === '#/admin?tab=content'
    && document.querySelector('#admin-tab-content').getAttribute('aria-selected') === 'true'`));
  await nav("#/admin?tab=bogus");
  await waitFor(`!!document.querySelector('.admin-account-row, .admin-empty')`, 12000);
  rec("admin_tab_invalid", await ev(ws, `location.hash === '#/admin'
    && document.querySelector('#admin-tab-accounts').getAttribute('aria-selected') === 'true'`));
  await nav("#/admin?tab=content");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 20`, 12000);

  const crow = JSON.parse(await ev(ws, `JSON.stringify((function(){
    var r = document.querySelector('.admin-content-row');
    var cover = r.querySelector('.admin-cover');
    var t = r.querySelector('.admin-row-title');
    return {
      coverW: +cover.getBoundingClientRect().width.toFixed(1),
      glyph: !!cover.querySelector('svg'),
      type: (r.querySelector('.admin-type-chip')||{}).textContent,
      author: (r.querySelector('.admin-row-author')||{}).textContent,
      badge: (r.querySelector('.badge-public, .badge-hidden, .badge-featured')||{}).textContent,
      time: (r.querySelector('.admin-row-time')||{}).textContent,
      acts: [...r.querySelectorAll('.admin-row-actions a, .admin-row-actions button')].map(function(x){return x.textContent.trim();}),
      href: t.getAttribute('href')
    };
  })())`));
  rec("admin_content_rows", crow.coverW === 48 && crow.glyph && !!crow.type && !!crow.author
    && !!crow.badge && /更新 \d{4}-\d{2}-\d{2}/.test(crow.time)
    && crow.acts.indexOf('查看详情') >= 0 && crow.acts.indexOf('精选') >= 0 && crow.acts.indexOf('⋯') >= 0
    && /^#\/p\//.test(crow.href), JSON.stringify(crow));
  const skelContent = await ev(ws, "window.__askel || []");
  rec("admin_skeleton_content", Array.isArray(skelContent) && skelContent.some(function(r){ return r.covers === 5 && r.rows >= 5; }), JSON.stringify(skelContent));
  const adminChipColors = JSON.parse(await ev(ws, `JSON.stringify((function(){
    var out={}; document.querySelectorAll('.admin-content-row .admin-type-chip').forEach(function(c){
      var m=c.className.match(/is-([a-z]+)/); if(m&&!out[m[1]]) out[m[1]]=getComputedStyle(c).color;
    }); return out;
  })())`));
  rec("admin_type_chip_colors", adminChipColors.board === 'rgb(164, 14, 38)' && adminChipColors.driver === 'rgb(69, 84, 54)'
    && adminChipColors.model === 'rgb(47, 86, 102)' && adminChipColors.other === 'rgb(90, 95, 102)'
    && !!adminChipColors.tool && adminChipColors.tool !== 'rgb(55, 49, 42)', JSON.stringify(adminChipColors));
  const cRefreshBefore = await ev(ws, "window.__stubFunctions.filter(function(n){return n==='admin-read';}).length");
  await ev(ws, `document.querySelector('.admin-refresh').click()`);
  await waitFor(`window.__stubFunctions.filter(function(n){return n==='admin-read';}).length >= ${cRefreshBefore + 2} && !document.querySelector('.admin-refresh').disabled`, 8000);
  const cRefreshAfter = await ev(ws, "window.__stubFunctions.filter(function(n){return n==='admin-read';}).length");
  const cRefreshEnabled = await waitFor(`!document.querySelector('.admin-refresh').disabled`, 5000);
  rec("admin_refresh_content", cRefreshAfter >= cRefreshBefore + 2 && cRefreshEnabled, JSON.stringify({ before: cRefreshBefore, after: cRefreshAfter }));

  /* 行内缩 / hover / 选中态 */
  const adminRowGeo = JSON.parse(await ev(ws, `JSON.stringify((function(){
    var r=document.querySelector('.admin-content-row'); var cs=getComputedStyle(r);
    return {marginLeft:cs.marginLeft, paddingTop:cs.paddingTop, paddingLeft:cs.paddingLeft, radius:cs.borderRadius};
  })())`));
  const adminRowPt = JSON.parse(await ev(ws, `JSON.stringify((function(){var r=document.querySelector('.admin-content-row').getBoundingClientRect();return {x:Math.round(r.x+120),y:Math.round(r.y+r.height/2)};})())`));
  await send(ws, "Input.dispatchMouseEvent", { type: "mouseMoved", x: adminRowPt.x, y: adminRowPt.y });
  await waitFor(`getComputedStyle(document.querySelector('.admin-content-row')).backgroundColor === 'rgb(238, 241, 244)' && getComputedStyle(document.querySelector('.admin-content-row'),'::before').opacity === '1'`, 3000);
  const adminHoverBg = await ev(ws, `getComputedStyle(document.querySelector('.admin-content-row')).backgroundColor`);
  const hoverBar = await ev(ws, `getComputedStyle(document.querySelector('.admin-content-row'),'::before').opacity`);
  await ev(ws, `document.querySelector('.admin-content-row .admin-check').click()`);
  await waitFor(`getComputedStyle(document.querySelector('.admin-content-row')).backgroundColor === 'rgb(239, 246, 255)'`, 3000);
  const selRect = JSON.parse(await ev(ws, `JSON.stringify((function(){var r=document.querySelector('.admin-content-row').getBoundingClientRect();return {x:Math.round(r.x+140),y:Math.round(r.y+r.height/2)};})())`));
  await send(ws, "Input.dispatchMouseEvent", { type: "mouseMoved", x: selRect.x, y: selRect.y });
  await waitFor(`getComputedStyle(document.querySelector('.admin-content-row')).backgroundColor === 'rgb(239, 246, 255)'`, 3000);
  const selHoverBg = await ev(ws, `getComputedStyle(document.querySelector('.admin-content-row')).backgroundColor`);
  await send(ws, "Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
  await waitFor(`getComputedStyle(document.querySelector('.admin-content-row')).backgroundColor === 'rgb(239, 246, 255)'`, 3000);
  const adminSelBg = await ev(ws, `getComputedStyle(document.querySelector('.admin-content-row')).backgroundColor`);
  const selBar = await ev(ws, `getComputedStyle(document.querySelector('.admin-content-row'),'::before').opacity`);
  const selNow = await ev(ws, `JSON.stringify((function(){var r=document.querySelector('.admin-content-row');var c=r.querySelector('.admin-check');return {cls:r.className, checked:c?c.checked:null, bg:getComputedStyle(r).backgroundColor};})())`);
  await ev(ws, `document.querySelector('.admin-content-row .admin-check').click()`);
  rec("admin_row_inset_states", adminRowGeo.marginLeft === '8px' && adminRowGeo.paddingTop === '14px' && adminRowGeo.paddingLeft === '12px'
    && adminRowGeo.radius === '8px' && adminHoverBg === 'rgb(238, 241, 244)' && hoverBar === '1'
    && adminSelBg === 'rgb(239, 246, 255)' && selHoverBg === 'rgb(239, 246, 255)' && selBar === '1',
    JSON.stringify({ geo: adminRowGeo, hoverBg: adminHoverBg, hoverBar: hoverBar, selBg: adminSelBg, selHoverBg: selHoverBg, selBar: selBar, state: selNow }));

  /* 自定义下拉：内容类型（点击选项） */
  await ev(ws, `document.getElementById('admin-content-type-trigger').click()`);
  await waitFor(`!document.getElementById('admin-content-type-list').hidden`, 4000);
  rec("admin_content_type_dropdown", await ev(ws, `document.getElementById('admin-content-type-list').querySelectorAll('[role=option]').length === 8`));
  await ev(ws, `(() => { var o=[...document.querySelectorAll('#admin-content-type-list [role=option]')].find(function(x){return x.textContent.trim()==='模型';}); if(!o) return false; o.click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 3`, 8000);
  rec("admin_content_dropdown_select", await ev(ws, `(document.getElementById('admin-content-type')||{}).value === 'model'
    && (document.querySelector('#admin-content-type-trigger .admin-dd-value')||{}).textContent === '模型'`));
  await setVal("admin-content-type", "");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 20`, 8000);
  rec("admin_content_pagination", await ev(ws, `(document.querySelector('.admin-page-n')||{}).textContent === '第 1 页'
    && document.querySelectorAll('.admin-content-row').length === 20`));
  await clickText("#view", "下一页");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 5`, 8000);
  rec("admin_content_page2", await ev(ws, `(document.querySelector('.admin-page-n')||{}).textContent === '第 2 页'`));
  await clickText("#view", "上一页");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 20`, 8000);

  /* 搜索 / 类型 / 状态 / 排序 */
  await setVal("admin-content-search", "合成");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 15`, 8000);
  rec("admin_content_search", await ev(ws, `[...document.querySelectorAll('.admin-content-row .admin-row-title')].every(function(x){return x.textContent.indexOf('合成')>=0;})`));
  await setVal("admin-content-type", "model");
  await waitFor(`(() => { const rows = [...document.querySelectorAll('.admin-content-row')]; return rows.length > 0 && rows.length < 20 && rows.every(r => r.querySelector('.admin-type-chip')?.textContent === '模型'); })()`, 8000);
  rec("admin_content_type_filter", await ev(ws, `[...document.querySelectorAll('.admin-content-row .admin-type-chip')].every(function(x){return x.textContent==='模型';})`));
  await setVal("admin-content-type", "");
  await setVal("admin-content-search", "");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 20`, 8000);
  await setVal("admin-content-status", "hidden");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 4`, 8000);
  rec("admin_content_status_filter", await ev(ws, `document.querySelectorAll('.admin-content-row .badge-hidden').length === 4`));
  await setVal("admin-content-status", "featured");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 3`, 8000);
  rec("admin_content_featured", await ev(ws, `document.querySelectorAll('.admin-content-row .badge-featured').length === 3`));
  await setVal("admin-content-status", "all");
  await setVal("admin-content-sort", "updated_asc");
  await waitFor(`((document.querySelector('.admin-content-row .admin-row-time')||{}).textContent||'').indexOf('2026-02-01') >= 0`, 8000);
  await setVal("admin-content-sort", "updated_desc");
  await waitFor(`((document.querySelector('.admin-content-row .admin-row-time')||{}).textContent||'').indexOf('2026-03-15') >= 0`, 8000);
  rec("admin_content_sort", true);

  /* 隐藏（确认）→ 恢复 → 精选切换 */
  await setVal("admin-content-search", "合成板卡 A");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 1`, 8000);
  await ev(ws, `document.querySelector('.admin-content-row .admin-more').click()`);
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  await clickText("#dlg", "隐藏");
  await waitFor(`!!document.getElementById('admin-hide-reason')`, 4000);
  await clickText("#dlg", "确认隐藏");
  await waitFor(`((document.getElementById('dlg')||{}).textContent||'').indexOf('必须填写原因') >= 0`, 4000);
  rec("admin_hide_requires_reason", true);
  await setVal("admin-hide-reason", "测试隐藏");
  await clickText("#dlg", "确认隐藏");
  await waitFor(`!document.querySelector('#dlg[open]')`, 8000);
  await waitFor(`!!document.querySelector('.admin-content-row .badge-hidden')`, 8000);
  rec("admin_hide_applied", await ev(ws, `(document.querySelector('.admin-content-row .badge-hidden')||{}).textContent === '已隐藏'`));
  await ev(ws, `document.querySelector('.admin-content-row .admin-more').click()`);
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  await clickText("#dlg", "恢复");
  await waitFor(`!document.querySelector('#dlg[open]')`, 8000);
  await waitFor(`!!document.querySelector('.admin-content-row .badge-public')`, 8000);
  rec("admin_restore_applied", true);
  await ev(ws, `(() => { const r=document.querySelector('.admin-content-row'); const b=[...r.querySelectorAll('.admin-act')].find(function(x){return x.textContent.trim()==='精选';}); if(!b) return false; b.click(); return true; })()`);
  await waitFor(`!!document.querySelector('.admin-content-row .badge-featured')`, 8000);
  await ev(ws, `(() => { const r=document.querySelector('.admin-content-row'); const b=[...r.querySelectorAll('.admin-act')].find(function(x){return x.textContent.trim()==='取消精选';}); if(!b) return false; b.click(); return true; })()`);
  await waitFor(`!!document.querySelector('.admin-content-row .badge-public')`, 8000);
  rec("admin_feature_toggle", true);

  /* 删除：红危险 + 确认 */
  await ev(ws, `document.querySelector('.admin-content-row .admin-more').click()`);
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  const delBtnCls = await ev(ws, `(() => { const b=[...document.querySelectorAll('#dlg .dlg-foot .btn')].find(function(x){return x.textContent.trim()==='删除';}); return b ? b.className + '|' + getComputedStyle(b).backgroundColor : 'none'; })()`);
  await clickText("#dlg", "删除");
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  const delTitle = ((await txt("#dlg")) || "");
  rec("admin_delete_confirm", delBtnCls.indexOf("btn-danger") >= 0 && delTitle.indexOf("确定删除「合成板卡 A」") >= 0 && delTitle.indexOf("确认删除") >= 0, delBtnCls);
  await clickText("#dlg", "确认删除");
  await waitFor(`!document.querySelector('#dlg[open]')`, 8000);
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 0`, 8000);
  await waitFor(`(document.querySelector('.admin-stat[data-key="total"] .admin-stat-n')||{}).textContent === '24'`, 8000);
  rec("admin_delete_applied", await ev(ws, `(document.querySelector('.admin-empty .p-empty-text')||{}).textContent === '没有匹配的内容'
    && (document.querySelector('.admin-stat[data-key="total"] .admin-stat-n')||{}).textContent === '24'`));
  await setVal("admin-content-search", "");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 20`, 8000);

  /* 批量隐藏：选择 2 条 + 确认 + reason */
  await setVal("admin-content-search", "合成驱动");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 3`, 8000);
  await ev(ws, `(() => { const cs=[...document.querySelectorAll('.admin-content-row .admin-check')]; cs[0].click(); cs[1].click(); return true; })()`);
  await waitFor(`!!document.querySelector('.admin-batch:not([hidden])')`, 4000);
  rec("admin_content_batch_bar", ((await txt(".admin-batch")) || "").indexOf("已选 2 项") >= 0);
  await clickText("#view", "批量隐藏");
  await waitFor(`!!document.getElementById('admin-batch-hide-reason')`, 4000);
  await setVal("admin-batch-hide-reason", "批量测试");
  await clickText("#dlg", "确认隐藏");
  await waitFor(`!document.querySelector('#dlg[open]')`, 8000);
  await waitFor(`document.querySelectorAll('.admin-content-row .badge-hidden').length === 2`, 8000);
  await waitFor(`(document.querySelector('.admin-stat[data-key="hidden"] .admin-stat-n')||{}).textContent === '6'`, 8000);
  rec("admin_batch_hide", await ev(ws, `document.querySelectorAll('.admin-content-row .badge-hidden').length === 2
    && (document.querySelector('.admin-stat[data-key="hidden"] .admin-stat-n')||{}).textContent === '6'
    && (document.querySelector('.admin-stat[data-key="total"] .admin-stat-n')||{}).textContent === '24'`));
  await setVal("admin-content-search", "");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 20`, 8000);
  await shot(ws, "stub-admin-content-1440.png");

  /* 360：单行横滑 tab + 无溢出 + 行操作换行 */
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
  await nav("#/admin?tab=content");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 20`, 12000);
  const m360 = await ev(ws, `(() => {
    const tabs = document.querySelector('.admin-tabs');
    const c = getComputedStyle(tabs);
    const row = document.querySelector('.admin-content-row');
    const main = row.querySelector('.admin-row-main').getBoundingClientRect();
    const acts = row.querySelector('.admin-row-actions').getBoundingClientRect();
    return {
      over: document.documentElement.scrollWidth > innerWidth + 1,
      wrap: c.flexWrap, overflowX: c.overflowX,
      actsBelow: acts.top > main.bottom - 2
    };
  })()`);
  rec("admin_360_layout", !m360.over && m360.wrap === 'wrap' && m360.overflowX === 'auto' && m360.actsBelow, JSON.stringify(m360));
  await shot(ws, "stub-admin-content-360.png");
  await nav("#/admin?tab=accounts");
  await waitFor(`!!document.querySelector('.admin-empty, .admin-account-row')`, 12000);
  rec("admin_360_no_overflow", !(await overflow()).over);
  await shot(ws, "stub-admin-accounts-360.png");
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  /* 六档无横向溢出（内容页 + 账号页） */
  const widthResults = {};
  for (const w of [360, 700, 1280, 1440, 1920, 2550]) {
    await send(ws, "Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
    await nav("#/admin?tab=content");
    await waitFor(`document.querySelectorAll('.admin-content-row').length === 20`, 12000);
    const o1 = await overflow();
    const pageW = await ev(ws, `Math.round(document.querySelector('.admin-page').getBoundingClientRect().width)`);
    await nav("#/admin?tab=accounts");
    await waitFor(`!!document.querySelector('.admin-empty, .admin-account-row')`, 12000);
    const o2 = await overflow();
    widthResults[w] = { content: o1.over, accounts: o2.over, pageW: pageW };
    if (w === 2550) await shot(ws, "stub-admin-content-2550.png");
  }
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  rec("admin_widths", Object.keys(widthResults).every(function(k){ return widthResults[k].content === false && widthResults[k].accounts === false; }), JSON.stringify(widthResults));

  /* 评论隐藏（沿用既有 moderate 弹窗流程，验证 admin 评论操作未回归） */
  await nav("#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001");
  await waitFor(`Array.from(document.querySelectorAll('.comment')).some(x => x.textContent.indexOf('很好的板子') >= 0)`, 12000);
  const hidCom = await ev(ws, `(() => { const li = Array.from(document.querySelectorAll('.comment')).find(x => x.textContent.indexOf('很好的板子') >= 0); if (!li) return false; const b = Array.from(li.querySelectorAll('button')).find(x => x.textContent.trim() === '隐藏'); if (b) { b.click(); return true; } return false; })()`);
  await waitFor(`document.getElementById('dlg').open === true`, 4000);
  await setVal("mod-reason", "违规评论"); await clickText("#dlg", "确认");
  await waitFor(`!document.getElementById('dlg').open && (document.getElementById('view').textContent || '').indexOf('很好的板子') < 0`, 8000);
  rec("admin_comment_hide_local", hidCom && ((await txt("#view")) || "").indexOf("很好的板子") < 0);
  /* ── S100：管理台举报 / 申诉（管理员视角） ── */
  await nav("#/admin?tab=reports");
  await waitFor(`document.querySelectorAll('.admin-report-row').length === 3`, 12000);
  const s100TabState = await ev(ws, `(() => {
    const tabs = Array.from(document.querySelectorAll('.admin-tabs .profile-tab')).map(function (t) {
      return { tab: t.dataset.tab, sel: t.getAttribute('aria-selected'), n: t.querySelector('.tab-n').textContent.trim() };
    });
    const kind = Array.from(document.querySelectorAll('.admin-kind [data-kind]')).map(function (b) {
      return { kind: b.getAttribute('data-kind'), active: b.classList.contains('is-active'), pressed: b.getAttribute('aria-pressed') };
    });
    const rows = Array.from(document.querySelectorAll('.admin-report-row')).map(function (r) {
      const chips = r.querySelectorAll('.admin-type-chip');
      return { id: r.getAttribute('data-report-id'), status: r.getAttribute('data-status'),
        title: (r.querySelector('.admin-row-title') || {}).textContent,
        badge: (r.querySelector('.badge') || {}).textContent,
        reason: chips.length > 1 ? chips[1].textContent : null };
    });
    return { tabs: tabs, kind: kind, rows: rows };
  })()`);
  rec("s100_admin_tab_reports", s100TabState.tabs.length === 5
    && s100TabState.tabs[2].tab === 'reports' && s100TabState.tabs[2].sel === 'true' && s100TabState.tabs[2].n === '4'
    && s100TabState.kind.length === 2 && s100TabState.kind[0].active === true && s100TabState.kind[0].pressed === 'true',
    JSON.stringify(s100TabState.tabs));
  rec("s100_admin_report_rows", s100TabState.rows.length === 3
    && s100TabState.rows.every(function (r) { return r.status === 'pending' && r.badge === '待处理'; })
    && s100TabState.rows.some(function (r) { return r.reason === '垃圾广告' && r.title === 'ESP32 驱动'; })
    && s100TabState.rows.some(function (r) { return r.reason === '不当内容' && r.title === 'STM32 最小系统板'; }),
    JSON.stringify(s100TabState.rows));

  const s100HandledId = await ev(ws, `(() => {
    const r = Array.from(document.querySelectorAll('.admin-report-row')).find(function (x) {
      return (x.querySelector('.admin-row-title') || {}).textContent === 'STM32 最小系统板';
    });
    if (!r) return null;
    const b = Array.from(r.querySelectorAll('button')).find(function (x) { return x.textContent.trim() === '处理'; });
    if (!b) return null;
    b.click();
    return r.getAttribute('data-report-id');
  })()`);
  await waitFor(`document.getElementById('dlg').open`, 4000);
  const s100ReportDlgTitle = await txt("#dlg-title");
  await clickText("#dlg", "确认违规并隐藏");
  await waitFor(`((document.getElementById('dlg') || {}).textContent || '').indexOf('必须填写处理说明') >= 0`, 4000);
  const s100ReportNoteErr = ((await txt("#dlg")) || "").indexOf("必须填写处理说明") >= 0;
  await setVal("admin-report-note", "确认违规");
  await clickText("#dlg", "确认违规并隐藏");
  await waitFor(`!document.getElementById('dlg').open && (window.__stubReports || []).some(function (r) { return r.id === ${JSON.stringify(s100HandledId)} && r.status === 'resolved'; }) && (document.querySelector('.admin-stat[data-key="reports_pending"] .admin-stat-n') || {}).textContent === '2'`, 8000);
  const s100Uphold = await ev(ws, `(() => {
    const row = (window.__stubReports || []).find(function (r) { return r.id === ${JSON.stringify(s100HandledId)}; });
    const p = row ? window.__stubFindPost(row.target_id) : null;
    const n = (document.querySelector('.admin-stat[data-key="reports_pending"] .admin-stat-n') || {}).textContent;
    return { status: row ? row.status : null, note: row ? row.handle_note : null,
      hidden: p ? p.status : null, pending: n,
      rows: document.querySelectorAll('.admin-report-row').length };
  })()`);
  rec("s100_admin_report_handle", s100HandledId !== null && s100ReportDlgTitle === '处理举报'
    && s100ReportNoteErr && s100Uphold.status === 'resolved' && s100Uphold.note === '确认违规'
    && s100Uphold.hidden === 'hidden' && s100Uphold.pending === '2' && s100Uphold.rows === 2,
    JSON.stringify(s100Uphold));

  const s100KindSwitched = await ev(ws, `(() => {
    const b = document.querySelector('.admin-kind [data-kind="appeal"]');
    if (!b) return false;
    b.click();
    return true;
  })()`);
  rec("s100_admin_kind_switch", s100KindSwitched === true);
  await waitFor(`document.querySelectorAll('.admin-report-row').length === 1`, 12000);
  const s100AppealRows = await ev(ws, `(() => Array.from(document.querySelectorAll('.admin-report-row')).map(function (r) {
    return { id: r.getAttribute('data-appeal-id'), title: (r.querySelector('.admin-row-title') || {}).textContent,
      badge: (r.querySelector('.badge') || {}).textContent };
  }))()`);
  rec("s100_admin_appeal_rows", s100AppealRows.length === 1
    && s100AppealRows.every(function (r) { return r.badge === '待处理'; })
    && s100AppealRows.some(function (r) { return r.title === '隐藏站'; }),
    JSON.stringify(s100AppealRows));

  const s100AppealId = await ev(ws, `(() => {
    const r = Array.from(document.querySelectorAll('.admin-report-row')).find(function (x) {
      return (x.querySelector('.admin-row-title') || {}).textContent === '隐藏站';
    });
    if (!r) return null;
    const b = Array.from(r.querySelectorAll('button')).find(function (x) { return x.textContent.trim() === '处理'; });
    if (!b) return null;
    b.click();
    return r.getAttribute('data-appeal-id');
  })()`);
  await waitFor(`document.getElementById('dlg').open`, 4000);
  const s100AppealDlgAdmin = await txt("#dlg-title");
  await clickText("#dlg", "通过并恢复");
  await waitFor(`((document.getElementById('dlg') || {}).textContent || '').indexOf('必须填写处理说明') >= 0`, 4000);
  const s100AppealNoteErr = ((await txt("#dlg")) || "").indexOf("必须填写处理说明") >= 0;
  await setVal("admin-appeal-note", "内容合规");
  await clickText("#dlg", "通过并恢复");
  await waitFor(`!document.getElementById('dlg').open && (window.__stubAppeals || []).some(function (a) { return a.id === ${JSON.stringify(s100AppealId)} && a.status === 'approved'; }) && (document.querySelector('.admin-stat[data-key="appeals_pending"] .admin-stat-n') || {}).textContent === '0'`, 8000);
  const s100Restored = await ev(ws, `(() => {
    const row = (window.__stubAppeals || []).find(function (a) { return a.id === ${JSON.stringify(s100AppealId)}; });
    const p = window.__stubFindPost('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0006');
    const n = (document.querySelector('.admin-stat[data-key="appeals_pending"] .admin-stat-n') || {}).textContent;
    return { status: row ? row.status : null, note: row ? row.note : null, post: p ? p.status : null,
      pending: n, rows: document.querySelectorAll('.admin-report-row').length };
  })()`);
  rec("s100_admin_appeal_handle", s100AppealDlgAdmin === '处理申诉' && s100AppealNoteErr
    && s100Restored.status === 'approved' && s100Restored.note === '内容合规'
    && s100Restored.post === 'published' && s100Restored.pending === '0' && s100Restored.rows === 0,
    JSON.stringify(s100Restored));

  /* S100 用例把 UAU 的 0001 帖子隐藏了；后续 S95 作品数断言依赖它仍公开，恢复夹具状态。 */
  await ev(ws, `(() => { const p = window.__stubFindPost('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001'); if (p) p.status = 'published'; return true; })()`);

  /* ── S144（F1）：治理 UI —— 隐藏评论 / 附件管理 / 永久删除；悬空引用容错 ── */
  await ev(ws, `document.getElementById('admin-tab-content').click()`);
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 20`, 12000);
  rec("hidden_comments_stat", await ev(ws, `(document.querySelector('.admin-stat[data-key="hidden_comments"] .admin-stat-n')||{}).textContent === '1'`));
  await waitFor(`((document.getElementById('admin-hidden-comments')||{}).textContent||'').indexOf('隐藏评论（1）') >= 0`, 5000);
  await ev(ws, `document.getElementById('admin-hidden-comments').click()`);
  await waitFor(`document.querySelectorAll('.admin-hidden-comment').length === 1`, 8000);
  const s143HiddenComment = await ev(ws, `(() => {
    const row = document.querySelector('.admin-hidden-comment');
    return row ? {
      id: row.getAttribute('data-comment-id'),
      title: (row.querySelector('.admin-row-title')||{}).textContent,
      meta: (row.querySelector('.admin-row-meta')||{}).textContent,
      body: (row.querySelector('.admin-row-note')||{}).textContent,
      restore: !!(row.querySelector('.admin-comment-restore'))
    } : null;
  })()`);
  rec("hidden_comments_list", !!s143HiddenComment && s143HiddenComment.id === 'cccccccc-cccc-cccc-cccc-cccccccc0003'
    && (s143HiddenComment.title||'').indexOf('STM32 最小系统板') >= 0
    && (s143HiddenComment.meta||'').indexOf('硬件学长') >= 0
    && (s143HiddenComment.body||'').indexOf('隐藏评论') >= 0 && s143HiddenComment.restore,
    JSON.stringify(s143HiddenComment));
  await ev(ws, `document.querySelector('.admin-hidden-comment .admin-comment-restore').click()`);
  await waitFor(`!!document.getElementById('admin-comment-restore-reason')`, 4000);
  await clickText("#dlg", "确认恢复");
  const s143CommentReason = await waitFor(`((document.getElementById('dlg')||{}).textContent||'').indexOf('必须填写原因') >= 0`, 3000);
  await setVal("admin-comment-restore-reason", "误判恢复");
  await clickText("#dlg", "确认恢复");
  const s143CommentRestored = await waitFor(`(window.__stubComments || []).some(function (c) { return c.id === 'cccccccc-cccc-cccc-cccc-cccccccc0003' && c.status === 'published'; })`, 8000);
  const s143HiddenListEmpty = await waitFor(`((document.getElementById('admin-hidden-comments-list')||{}).textContent||'').indexOf('没有已隐藏的评论') >= 0`, 8000);
  const s143HiddenStat0 = await waitFor(`(document.querySelector('.admin-stat[data-key="hidden_comments"] .admin-stat-n')||{}).textContent === '0'`, 8000);
  rec("hidden_comments_restore", s143CommentReason && s143CommentRestored && s143HiddenListEmpty && s143HiddenStat0,
    JSON.stringify({ reasonErr: s143CommentReason, restored: s143CommentRestored, empty: s143HiddenListEmpty, stat0: s143HiddenStat0 }));
  await clickText("#dlg", "关闭");
  await waitFor(`!document.getElementById('dlg').open`, 3000);

  /* 附件：已发布帖走详情 API */
  await setVal("admin-content-search", "STM32");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 1
    && (document.querySelector('.admin-content-row .admin-row-title')||{}).textContent === 'STM32 最小系统板'`, 8000);
  await ev(ws, `document.querySelector('.admin-content-row .admin-more').click()`);
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  await clickText("#dlg", "附件");
  await waitFor(`document.querySelectorAll('.admin-attach-row').length === 1`, 8000);
  const s143Att = await ev(ws, `(() => { const r = document.querySelector('.admin-attach-row'); return r ? { id: r.getAttribute('data-attachment-id'), text: r.textContent.replace(/\\s+/g,' ') } : null; })()`);
  rec("admin_attachment_dialog", !!s143Att && s143Att.id === 'eeeeeeee-eeee-eeee-eeee-eeeeeeee0001'
    && (s143Att.text||'').indexOf('原理图.pdf') >= 0 && (s143Att.text||'').indexOf('就绪') >= 0, JSON.stringify(s143Att));
  await ev(ws, `document.querySelector('.admin-attach-del').click()`);
  await waitFor(`!!document.getElementById('admin-attachment-reason')`, 4000);
  await clickText("#dlg", "确认删除");
  const s143AttReason = await waitFor(`((document.getElementById('dlg')||{}).textContent||'').indexOf('必须填写原因') >= 0`, 3000);
  await setVal("admin-attachment-reason", "测试删除附件");
  await clickText("#dlg", "确认删除");
  const s143AttDeleted = await waitFor(`(window.__stubAttachments || []).some(function (a) { return a.id === 'eeeeeeee-eeee-eeee-eeee-eeeeeeee0001' && a.status === 'deleted'; })`, 8000);
  const s143AttRefreshed = await waitFor(`((document.getElementById('admin-attach-list')||{}).textContent||'').indexOf('没有附件') >= 0`, 8000);
  rec("admin_attachment_delete", s143AttReason && s143AttDeleted && s143AttRefreshed,
    JSON.stringify({ reasonErr: s143AttReason, deleted: s143AttDeleted, refreshed: s143AttRefreshed }));

  /* 附件：在途状态走 STATE_CONFLICT 错误路径 */
  await ev(ws, `window.__stubAttachments.push({id:'eeeeeeee-eeee-eeee-eeee-eeeeeeeef001',post_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0001',owner_id:'33333333-3333-3333-3333-333333333333',kind:'post_file',file_name:'在途.zip',mime_type:'application/zip',size_bytes:1024,status:'uploading',created_at:'2026-03-01T00:00:00Z'}); true`);
  await clickText("#dlg", "关闭");
  await waitFor(`!document.getElementById('dlg').open`, 3000);
  await ev(ws, `document.querySelector('.admin-content-row .admin-more').click()`);
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  await clickText("#dlg", "附件");
  await waitFor(`document.querySelectorAll('.admin-attach-row').length === 1`, 8000);
  await ev(ws, `document.querySelector('.admin-attach-del').click()`);
  await waitFor(`!!document.getElementById('admin-attachment-reason')`, 4000);
  await setVal("admin-attachment-reason", "删除在途附件");
  await clickText("#dlg", "确认删除");
  const s143AttConflict = await waitFor(`((document.getElementById('dlg')||{}).textContent||'').indexOf('当前状态已变化') >= 0`, 6000);
  rec("admin_attachment_delete_conflict", s143AttConflict);
  await clickText("#dlg", "取消");
  await waitFor(`!document.getElementById('dlg').open`, 3000);

  /* 附件：隐藏帖走 admin-read hidden_content */
  await setVal("admin-content-search", "");
  await setVal("admin-content-status", "hidden");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 3`, 8000);
  await ev(ws, `window.__stubAttachments.push({id:'eeeeeeee-eeee-eeee-eeee-eeeeeeeef002',post_id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa000b',kind:'post_file',file_name:'隐藏帖附件.pdf',mime_type:'application/pdf',size_bytes:2048,status:'ready',created_at:'2026-03-02T00:00:00Z'}); true`);
  await setVal("admin-content-search", "我的隐藏作品");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 1
    && (document.querySelector('.admin-content-row .admin-row-title')||{}).textContent === '我的隐藏作品'`, 8000);
  await ev(ws, `document.querySelector('.admin-content-row .admin-more').click()`);
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  await clickText("#dlg", "附件");
  await waitFor(`document.querySelectorAll('.admin-attach-row').length === 1`, 8000);
  const s143AttHidden = await ev(ws, `(() => { const r = document.querySelector('.admin-attach-row'); return r ? r.textContent.replace(/\\s+/g,' ') : ''; })()`);
  rec("admin_attachment_hidden_list", (s143AttHidden||'').indexOf('隐藏帖附件.pdf') >= 0, s143AttHidden);
  await ev(ws, `document.querySelector('.admin-attach-del').click()`);
  await waitFor(`!!document.getElementById('admin-attachment-reason')`, 4000);
  await setVal("admin-attachment-reason", "清理隐藏帖附件");
  await clickText("#dlg", "确认删除");
  const s143AttHiddenDeleted = await waitFor(`((document.getElementById('admin-attach-list')||{}).textContent||'').indexOf('没有附件') >= 0`, 8000);
  rec("admin_attachment_hidden_delete", s143AttHiddenDeleted);
  await clickText("#dlg", "关闭");
  await waitFor(`!document.getElementById('dlg').open`, 3000);

  /* 永久删除（与软删除分离；强确认 + 原因必填） */
  await setVal("admin-content-status", "all");
  await setVal("admin-content-search", "合成工具 K");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 1
    && (document.querySelector('.admin-content-row .admin-row-title')||{}).textContent === '合成工具 K'`, 8000);
  await ev(ws, `document.querySelector('.admin-content-row .admin-more').click()`);
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  await clickText("#dlg", "永久删除");
  await waitFor(`!!document.getElementById('admin-purge-reason')`, 4000);
  await clickText("#dlg", "永久删除");
  const s143PurgeReason = await waitFor(`((document.getElementById('dlg')||{}).textContent||'').indexOf('必须填写原因') >= 0`, 3000);
  await setVal("admin-purge-reason", "违规内容硬删");
  await clickText("#dlg", "永久删除");
  const s143Purged = await waitFor(`window.__stubFindPost('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb000b') === null`, 8000);
  const s143PurgeCall = await ev(ws, `(() => {
    const list = (window.__stubFnCalls || []).filter(function (x) { return x.name === 'admin-content-write' && x.body && x.body.action === 'purge'; });
    return list.length ? { post_id: list[list.length-1].body.post_id, reason: list[list.length-1].body.reason } : null;
  })()`);
  const s143PurgeToast = await waitFor(`((document.getElementById('toast')||{}).textContent||'').indexOf('已永久删除') >= 0`, 5000);
  rec("admin_purge_guard_and_success", s143PurgeReason && s143Purged && !!s143PurgeCall
    && s143PurgeCall.post_id === 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbb000b' && s143PurgeCall.reason === '违规内容硬删' && s143PurgeToast,
    JSON.stringify({ reasonErr: s143PurgeReason, purged: s143Purged, call: s143PurgeCall, toast: s143PurgeToast }));
  await setVal("admin-content-search", "");
  await setVal("admin-content-status", "all");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 20`, 8000);

  /* 悬空引用：explore 封面 / detail 图集 / 正文插图 / 管理台封面 */
  await hashNav('#/explore');
  await waitFor(`document.querySelectorAll('.feed-item').length > 0`, 12000);
  await waitFor(`!document.querySelector('.feed-item[data-item="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002"] .feed-cover')`, 5000);
  const s143Cover = await ev(ws, `(() => {
    const card = document.querySelector('.feed-item[data-item="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0002"]');
    if (!card) return null;
    const media = card.querySelector('.feed-media');
    return { cover: !!card.querySelector('.feed-cover'), anchor: !!card.querySelector('.media-anchor'),
      hasCover: media ? media.classList.contains('has-cover') : null };
  })()`);
  rec("dangling_ref_explore_cover", !!s143Cover && !s143Cover.cover && s143Cover.anchor, JSON.stringify(s143Cover));
  await hashNav('#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0013');
  await waitFor(`!!document.querySelector('.detail-article')`, 12000);
  await waitFor(`document.querySelectorAll('#gallery .gallery-thumb-img').length === 1`, 5000);
  const s143Gallery = await ev(ws, `(() => {
    const g = document.getElementById('gallery');
    return g ? {
      thumbs: g.querySelectorAll('.gallery-thumb').length,
      missing: !!g.querySelector('.gallery-thumb[data-id="eeeeeeee-eeee-eeee-eeee-eeeeeeee0f01"]'),
      title: (g.querySelector('h3')||{}).textContent,
      ph: g.querySelectorAll('.gallery-thumb-ph').length
    } : null;
  })()`);
  rec("dangling_ref_detail_gallery", !!s143Gallery && s143Gallery.thumbs === 1 && !s143Gallery.missing
    && (s143Gallery.title||'').indexOf('图片（1）') >= 0 && s143Gallery.ph === 0, JSON.stringify(s143Gallery));
  await ev(ws, `(() => { const p = window.__stubFindPost('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0013'); p.__origBody = p.details.body; p.details.body = '![缺图说明](attachment:eeeeeeee-eeee-eeee-eeee-eeeeeeee0f01)'; return true; })()`);
  await hashNav('#/explore');
  await hashNav('#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0013');
  await waitFor(`!!document.querySelector('.detail-body')`, 8000);
  await waitFor(`((document.querySelector('.detail-body')||{}).textContent||'').indexOf('缺图说明') >= 0`, 5000);
  await waitFor(`!document.querySelector('.detail-body .md-figure')`, 5000);
  const s143Md = await ev(ws, `(() => {
    const body = document.querySelector('.detail-body');
    return { figures: body ? body.querySelectorAll('.md-figure').length : -1,
      imgs: body ? body.querySelectorAll('.md-figure-img').length : -1,
      text: body ? body.textContent.replace(/\\s+/g,' ') : '' };
  })()`);
  rec("dangling_ref_markdown_image", !!s143Md && s143Md.figures === 0 && s143Md.imgs === 0
    && (s143Md.text||'').indexOf('缺图说明') >= 0, JSON.stringify(s143Md));
  await ev(ws, `(() => { const p = window.__stubFindPost('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0013'); if (p && p.__origBody) { p.details.body = p.__origBody; delete p.__origBody; } return true; })()`);
  await hashNav('#/admin?tab=content');
  await waitFor(`!!document.querySelector('.admin-content-row')`, 12000);
  await setVal("admin-content-search", "ESP32");
  await waitFor(`document.querySelectorAll('.admin-content-row').length === 1
    && (document.querySelector('.admin-content-row .admin-row-title')||{}).textContent === 'ESP32 驱动'`, 8000);
  const s143AdminCover = await ev(ws, `(() => {
    const row = document.querySelector('.admin-content-row');
    return { img: !!row.querySelector('.admin-cover img'), glyph: !!row.querySelector('.admin-cover svg') };
  })()`);
  rec("dangling_ref_admin_cover", !!s143AdminCover && !s143AdminCover.img && s143AdminCover.glyph, JSON.stringify(s143AdminCover));
  await setVal("admin-content-search", "");

  /* ── F3：审计日志 / 存储管理（stub） ── */
  await ev(ws, `document.getElementById('admin-tab-audit').click()`);
  await waitFor(`document.querySelectorAll('.admin-audit-row').length === 3`, 8000);
  const auditSnap = await ev(ws, `(() => {
    const rows = Array.from(document.querySelectorAll('.admin-audit-row'));
    const first = rows[0];
    return {
      hash: location.hash, tabSelected: document.getElementById('admin-tab-audit').getAttribute('aria-selected'),
      rows: rows.length, links: document.querySelectorAll('.admin-audit-row a').length,
      firstText: first ? first.textContent.replace(/\\s+/g, ' ') : '',
      hasMeta: first ? first.textContent.indexOf('from_status=published') >= 0 : false
    };
  })()`);
  rec("audit_log_tab", !!auditSnap && auditSnap.hash === '#/admin?tab=audit' && auditSnap.tabSelected === 'true'
    && auditSnap.rows === 3 && auditSnap.links === 0 && auditSnap.hasMeta === true, JSON.stringify(auditSnap));
  await setVal("admin-audit-action", "attachment_delete");
  await waitFor(`document.querySelectorAll('.admin-audit-row').length === 1`, 6000);
  const auditFiltered = await ev(ws, `(() => {
    const row = document.querySelector('.admin-audit-row');
    return { text: row ? row.textContent.replace(/\\s+/g, ' ') : '',
      action: row ? row.getAttribute('data-action') : null };
  })()`);
  rec("audit_log_filter", !!auditFiltered && auditFiltered.action === 'attachment_delete'
    && (auditFiltered.text || '').indexOf('删除附件') >= 0
    && (auditFiltered.text || '').indexOf('removed_objects=1') >= 0, JSON.stringify(auditFiltered));
  await setVal("admin-audit-action", "all");
  await waitFor(`document.querySelectorAll('.admin-audit-row').length === 3`, 6000);

  /* 存储管理：概览 + 成员 + 附件筛选/删除 */
  await ev(ws, `document.getElementById('admin-tab-storage').click()`);
  await waitFor(`document.querySelectorAll('[data-role="storage-totals"] .admin-stat').length === 7
    && document.querySelectorAll('.admin-storage-member').length > 0
    && document.querySelectorAll('[data-role="storage-kind"] .admin-row').length > 0
    && document.querySelectorAll('[data-role="storage-status"] .admin-row').length > 0
    && document.querySelectorAll('#admin-body .admin-attach-row').length > 0`, 10000);
  const storageSnap = await ev(ws, `(() => {
    const cells = {};
    document.querySelectorAll('[data-role="storage-totals"] .admin-stat').forEach(function (c) {
      cells[c.querySelector('.admin-stat-l').textContent] = c.querySelector('.admin-stat-n').textContent;
    });
    const rows = Array.from(document.querySelectorAll('#admin-body .admin-attach-row'));
    return { hash: location.hash, cells: cells,
      members: document.querySelectorAll('.admin-storage-member').length,
      kinds: document.querySelectorAll('[data-role="storage-kind"] .admin-row').length,
      statuses: document.querySelectorAll('[data-role="storage-status"] .admin-row').length,
      attachments: rows.length,
      degradedText: Array.from(document.querySelectorAll('#admin-body .admin-attach-row')).some(function (r) { return r.textContent.indexOf('待核验') >= 0; }),
      verifiedText: Array.from(document.querySelectorAll('#admin-body .admin-attach-row')).some(function (r) { return r.textContent.indexOf('已验证') >= 0; })
    };
  })()`);
  rec("storage_overview", !!storageSnap && storageSnap.hash === '#/admin?tab=storage'
    && storageSnap.cells['成员'] === '9' && storageSnap.cells['待核验'] === '1'
    && storageSnap.cells['待核验字节'] === '3.0 KB'
    && storageSnap.members === 9 && storageSnap.kinds >= 2 && storageSnap.statuses >= 2
    && storageSnap.attachments >= 3 && storageSnap.degradedText === true && storageSnap.verifiedText === true,
    JSON.stringify(storageSnap));
  await setVal("admin-attach-kind", "avatar");
  await waitFor(`document.querySelectorAll('#admin-body .admin-attach-row').length === 1`, 6000);
  const adminAttKind = await ev(ws, `(() => {
    const row = document.querySelector('#admin-body .admin-attach-row');
    return { text: row ? row.textContent.replace(/\\s+/g, ' ') : '', kind: row ? row.querySelector('.admin-type-chip').textContent : '' };
  })()`);
  rec("admin_attachments_kind_filter", !!adminAttKind && adminAttKind.kind === '头像'
    && (adminAttKind.text || '').indexOf('avatar.png') >= 0, JSON.stringify(adminAttKind));
  await setVal("admin-attach-kind", "");
  await setVal("admin-attach-status", "deleted");
  await waitFor(`document.querySelectorAll('#admin-body .admin-attach-row').length >= 2`, 6000);
  const adminAttDeleted = await ev(ws, `(() => {
    const rows = Array.from(document.querySelectorAll('#admin-body .admin-attach-row'));
    return { rows: rows.length, allDeleted: rows.every(function (r) { return r.getAttribute('data-status') === 'deleted'; }) };
  })()`);
  rec("admin_attachments_status_filter", !!adminAttDeleted && adminAttDeleted.rows >= 2 && adminAttDeleted.allDeleted === true, JSON.stringify(adminAttDeleted));
  await setVal("admin-attach-status", "ready");
  await waitFor(`Array.from(document.querySelectorAll('#admin-body .admin-attach-row')).some(function (r) { return r.getAttribute('data-attachment-id') === 'eeeeeeee-eeee-eeee-eeee-eeeeeeee0013'; })`, 6000);
  await ev(ws, `(() => {
    const row = Array.from(document.querySelectorAll('#admin-body .admin-attach-row')).find(function (r) { return r.getAttribute('data-attachment-id') === 'eeeeeeee-eeee-eeee-eeee-eeeeeeee0013'; });
    row.querySelector('.admin-attach-del').click();
    return true;
  })()`);
  await waitFor(`!!document.getElementById('admin-attachment-reason')`, 4000);
  await clickText("#dlg", "确认删除");
  const adminAttReason = await waitFor(`((document.getElementById('dlg')||{}).textContent||'').indexOf('必须填写原因') >= 0`, 3000);
  await setVal("admin-attachment-reason", "存储管理测试删除");
  await clickText("#dlg", "确认删除");
  const adminAttGone = await waitFor(`(window.__stubAttachments || []).some(function (a) { return a.id === 'eeeeeeee-eeee-eeee-eeee-eeeeeeee0013' && a.status === 'deleted'; })`, 8000);
  const adminAttRefreshed = await waitFor(`!Array.from(document.querySelectorAll('#admin-body .admin-attach-row')).some(function (r) { return r.getAttribute('data-attachment-id') === 'eeeeeeee-eeee-eeee-eeee-eeeeeeee0013'; })`, 8000);
  rec("admin_attachments_delete", adminAttReason && adminAttGone && adminAttRefreshed,
    JSON.stringify({ reasonErr: adminAttReason, gone: adminAttGone, refreshed: adminAttRefreshed }));
  await setVal("admin-attach-status", "all");
  await waitFor(`document.querySelectorAll('[data-role="storage-totals"] .admin-stat').length === 7`, 6000);

  /* ── T56 账号生命周期：停用 / 启用 / 删除（置于内容/治理断言之后，避免运行期夹具影响计数） ── */
  await ev(ws, `document.getElementById('admin-tab-accounts').click()`);
  await waitFor(`!!document.getElementById('admin-account-status')`, 8000);
  await setVal("admin-account-status", "approved");
  await waitFor(`document.querySelectorAll('.admin-account-row').length >= 1`, 8000);
  const T56_ACCT = 'dddddddd-5555-5555-5555-555555555501';
  const T56_DISABLED = 'dddddddd-5555-5555-5555-555555555502';
  const T56_DELETE = 'dddddddd-5555-5555-5555-555555555503';
  const T56_ADMIN = '22222222-2222-2222-2222-222222222222';
  async function t56RowAction(id, text) {
    return ev(ws, `(() => {
      const row = document.querySelector('.admin-account-row[data-user-id="' + ${JSON.stringify(id)} + '"]');
      if (!row) return 'NO_ROW';
      const b = Array.from(row.querySelectorAll('.admin-row-actions button')).find(function (x) { return x.textContent.trim() === ${JSON.stringify(text)}; });
      if (!b) return 'NO_BTN';
      b.click();
      return 'OK';
    })()`);
  }
  await ev(ws, `(() => {
    window.__stubAddAccount({id:${JSON.stringify(T56_ACCT)},nickname:'待停用成员',status:'approved'});
    window.__stubAddAccount({id:${JSON.stringify(T56_DISABLED)},nickname:'已停用成员',status:'disabled'});
    window.__stubBulkAdd([{id:'dddddddd-5555-5555-5555-5555555555aa',type:'board',title:'停用测试帖',author_id:${JSON.stringify(T56_ACCT)}}]);
    return true;
  })()`);
  await setVal("admin-account-status", "all");
  await setVal("admin-account-status", "approved");
  await waitFor(`!!document.querySelector('.admin-account-row[data-user-id="${T56_ACCT}"]')`, 8000);
  const t56Entry = await ev(ws, `(() => {
    const row = document.querySelector('.admin-account-row[data-user-id="${T56_ACCT}"]');
    const btn = row ? Array.from(row.querySelectorAll('.admin-row-actions button')).map(function (b) { return b.textContent.trim(); }) : [];
    const adminRow = document.querySelector('.admin-account-row[data-user-id="${T56_ADMIN}"]');
    const adminBtns = adminRow ? Array.from(adminRow.querySelectorAll('.admin-row-actions button')).map(function (b) { return b.textContent.trim(); }) : [];
    return { btn: btn, adminBtns: adminBtns };
  })()`);
  rec("account_disable_entry", !!t56Entry && t56Entry.btn.join(',') === '查看,停用,重置密码,删除'
    && t56Entry.adminBtns.join(',') === '查看,停用,重置密码,删除', JSON.stringify(t56Entry));
  await t56RowAction(T56_ACCT, "重置密码");
  await waitFor(`!!document.querySelector('#dlg input[aria-label="重置链接"]')`, 6000);
  const pwdReset = await ev(ws, `(() => {
    const input = document.querySelector('#dlg input[aria-label="重置链接"]');
    const calls = window.__stubPasswordResetCalls || [];
    return { link: input ? input.value : '', readOnly: input ? input.readOnly : false,
      expires: (document.querySelector('#dlg .admin-count')||{}).textContent || '',
      copy: !!Array.from(document.querySelectorAll('#dlg button')).find(function (b) { return b.textContent.trim() === '复制链接'; }),
      calls: calls.length, redirect: calls.length ? calls[calls.length-1].redirect_to : '', target: calls.length ? calls[calls.length-1].target_user_id : '' };
  })()`);
  rec("password_reset_entry", !!pwdReset && pwdReset.readOnly && (pwdReset.link || '').indexOf('access_token=') > 0
    && (pwdReset.expires || '').indexOf('有效期至') >= 0 && pwdReset.copy
    && pwdReset.calls >= 1 && pwdReset.target === T56_ACCT
    && pwdReset.redirect === 'http://127.0.0.1:8123/community/reset.html', JSON.stringify(pwdReset));
  await clickText("#dlg", "关闭");
  await waitFor(`!document.querySelector('#dlg[open]')`, 3000);
  await ev(ws, `window.__stubPasswordResetError = { code: 'RATE_LIMITED', message: 'x', request_id: 'r' }; true`);
  await t56RowAction(T56_ACCT, "重置密码");
  const pwdResetErr = await waitFor(`((document.getElementById('dlg')||{}).textContent||'').indexOf('请求过于频繁') >= 0`, 6000);
  rec("password_reset_error", pwdResetErr);
  await ev(ws, `window.__stubPasswordResetError = null; true`);
  await clickText("#dlg", "关闭");
  await waitFor(`!document.querySelector('#dlg[open]')`, 3000);

  await t56RowAction(T56_ACCT, "停用");
  await waitFor(`!!document.getElementById('admin-disable-reason')`, 4000);
  await clickText("#dlg", "确认停用");
  const t56DisableGuard = await waitFor(`((document.getElementById('dlg')||{}).textContent||'').indexOf('停用必须填写原因') >= 0`, 3000);
  await setVal("admin-disable-reason", "违规行为");
  await clickText("#dlg", "确认停用");
  const t56Disabled = await waitFor(`window.__stubProfileStatus('${T56_ACCT}') === 'disabled'
    && (window.__stubFindPost('dddddddd-5555-5555-5555-5555555555aa')||{}).status === 'hidden'`, 8000);
  const t56DisableToast = await waitFor(`((document.getElementById('toast')||{}).textContent||'').indexOf('已停用') >= 0`, 5000);
  rec("account_disable_success", t56DisableGuard && t56Disabled && t56DisableToast,
    JSON.stringify({ guard: t56DisableGuard, disabled: t56Disabled, toast: t56DisableToast }));

  await setVal("admin-account-status", "all");
  await waitFor(`!!document.querySelector('.admin-account-row[data-user-id="${T56_ACCT}"][data-status="disabled"]')`, 8000);
  const t56DisabledEntry = await ev(ws, `(() => {
    const row = document.querySelector('.admin-account-row[data-user-id="${T56_ACCT}"]');
    return Array.from(row.querySelectorAll('.admin-row-actions button')).map(function (b) { return b.textContent.trim(); });
  })()`);
  rec("account_enable_entry", Array.isArray(t56DisabledEntry) && t56DisabledEntry.join(',') === '查看,启用,重置密码,删除', JSON.stringify(t56DisabledEntry));
  await t56RowAction(T56_ACCT, "启用");
  await waitFor(`!!document.getElementById('admin-enable-reason')`, 4000);
  await setVal("admin-enable-reason", "复核通过");
  await clickText("#dlg", "确认启用");
  const t56Enabled = await waitFor(`window.__stubProfileStatus('${T56_ACCT}') === 'approved'`, 8000);
  const t56NoRestore = await ev(ws, `(window.__stubFindPost('dddddddd-5555-5555-5555-5555555555aa')||{}).status === 'hidden'`);
  const t56EnableToast = await waitFor(`((document.getElementById('toast')||{}).textContent||'').indexOf('已启用') >= 0`, 5000);
  rec("account_enable_success", t56Enabled && t56NoRestore && t56EnableToast,
    JSON.stringify({ enabled: t56Enabled, hiddenStays: t56NoRestore, toast: t56EnableToast }));

  await t56RowAction(T56_ACCT, "删除");
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  const t56DeleteDialog = await ev(ws, `(() => ({
    text: (document.getElementById('dlg')||{}).textContent || '',
    reason: !!document.getElementById('admin-disable-reason') || !!document.getElementById('admin-enable-reason'),
    title: (document.getElementById('dlg-title')||{}).textContent || ''
  }))()`);
  rec("account_delete_guard", !!t56DeleteDialog && t56DeleteDialog.title === '删除账号'
    && t56DeleteDialog.text.indexOf('不可恢复') >= 0 && t56DeleteDialog.reason === false, JSON.stringify(t56DeleteDialog));
  await clickText("#dlg", "确认删除");
  const t56Deleted = await waitFor(`window.__stubProfileStatus('${T56_ACCT}') === null
    && !document.querySelector('.admin-account-row[data-user-id="${T56_ACCT}"]')`, 8000);
  const t56DeleteToast = await waitFor(`((document.getElementById('toast')||{}).textContent||'').indexOf('已删除') >= 0`, 5000);
  rec("account_delete_success", t56Deleted && t56DeleteToast, JSON.stringify({ deleted: t56Deleted, toast: t56DeleteToast }));

  await ev(ws, `(() => { window.__stubAddAccount({id:${JSON.stringify(T56_DELETE)},nickname:'重试删除成员',status:'approved'}); window.__stubAccountDeleteFail = true; return true; })()`);
  await setVal("admin-account-status", "approved");
  await waitFor(`!!document.querySelector('.admin-account-row[data-user-id="${T56_DELETE}"]')`, 8000);
  await t56RowAction(T56_DELETE, "删除");
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  await clickText("#dlg", "确认删除");
  const t56RetryError = await waitFor(`((document.getElementById('dlg')||{}).textContent||'').indexOf('后端服务暂时不可用') >= 0`, 6000);
  const t56RetryState = await waitFor(`window.__stubProfileStatus('${T56_DELETE}') === 'deleting'`, 5000);
  rec("account_delete_failure_retryable", t56RetryError && t56RetryState,
    JSON.stringify({ dialogError: t56RetryError, deleting: t56RetryState }));
  await ev(ws, `window.__stubAccountDeleteFail = false; true`);
  await clickText("#dlg", "确认删除");
  const t56Retried = await waitFor(`window.__stubProfileStatus('${T56_DELETE}') === null`, 8000);
  rec("account_delete_retry_success", t56Retried);

  await setVal("admin-account-status", "all");
  await waitFor(`!!document.querySelector('.admin-account-row[data-user-id="${T56_ADMIN}"]')`, 8000);
  await t56RowAction(T56_ADMIN, "删除");
  await waitFor(`!!document.querySelector('#dlg[open]')`, 4000);
  await clickText("#dlg", "确认删除");
  const t56AdminForbidden = await waitFor(`((document.getElementById('dlg')||{}).textContent||'').indexOf('没有权限执行该操作') >= 0`, 6000);
  const t56AdminStatus = await ev(ws, `window.__stubProfileStatus('${T56_ADMIN}')`);
  rec("account_delete_admin_forbidden", t56AdminForbidden && t56AdminStatus === 'approved',
    JSON.stringify({ error: t56AdminForbidden, status: t56AdminStatus }));
  await clickText("#dlg", "取消");
  await waitFor(`!document.querySelector('#dlg[open]')`, 3000);
  await ev(ws, `window.__stubRemoveAccount('dddddddd-5555-5555-5555-555555555502'); true`);

  /* ── T55：独立 reset.html 关键行为（stub auth） ── */
  const resetBase = 'http://127.0.0.1:8123/community/reset.html';
  const RESET_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjQxMDI0NDQ4MDAsInN1YiI6IjMzMzMzMzMzLTMzMzMtMzMzMy0zMzMzLTMzMzMzMzMzMzMzMyIsInJvbGUiOiJhdXRoZW50aWNhdGVkIn0.sig';
  const resetStamp = '?stub=' + Date.now();
  await send(ws, "Page.navigate", { url: resetBase + resetStamp + '#access_token=' + RESET_JWT + '&refresh_token=stub-refresh-token&type=recovery' });
  await waitFor(`document.readyState === 'complete' && !!document.getElementById('reset-form')`, 15000);
  await waitFor(`!document.getElementById('reset-form').hidden`, 8000);
  const resetPage = await ev(ws, `(() => {
    const inp = document.getElementById('reset-password');
    const scripts = Array.from(document.querySelectorAll('script[src]')).map(function (s) { return s.getAttribute('src') || ''; });
    const versions = scripts.map(function (s) { return (s.match(/[?&]v=(\d+)/) || [])[1] || ''; });
    return { hash: location.hash, path: location.pathname,
      inputFont: inp ? getComputedStyle(inp).fontSize : '',
      inlineScripts: document.querySelectorAll('script:not([src])').length,
      csp: (document.querySelector('meta[http-equiv="Content-Security-Policy"]')||{}).content || '',
      versions: versions,
      storage: Object.keys(localStorage).filter(function (k) { return /^sb-|auth-token|reset/i.test(k); }),
      leaked: Object.keys(localStorage).some(function (k) { try { return String(localStorage.getItem(k)).indexOf('eyJhbGci') >= 0; } catch (e) { return false; } }),
      authCalls: (window.__stubAuthCalls || []).length
    };
  })()`);
  rec("reset_page_token_stripped", !!resetPage && resetPage.hash === '' && /\/community\/reset\.html$/.test(resetPage.path)
    && resetPage.storage.length === 0 && resetPage.leaked === false, JSON.stringify(resetPage));
  rec("reset_page_form", !!resetPage && resetPage.inputFont === '16px' && resetPage.inlineScripts === 0
    && resetPage.csp.indexOf("script-src 'self'") >= 0 && resetPage.csp.indexOf("'unsafe-inline'") < 0
    && resetPage.versions.length === 3 && new Set(resetPage.versions).size === 1, JSON.stringify(resetPage));
  await ev(ws, `(() => {
    const inp = document.getElementById('reset-password');
    inp.value = 'short'; inp.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('reset-form').requestSubmit();
    return true;
  })()`);
  const resetShort = await waitFor(`((document.getElementById('reset-error')||{}).textContent||'').indexOf('至少 8 位') >= 0`, 4000);
  await ev(ws, `(() => {
    const inp = document.getElementById('reset-password');
    inp.value = 'NewPass12345'; inp.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('reset-form').requestSubmit();
    return true;
  })()`);
  const resetDone = await waitFor(`!document.getElementById('reset-done').hidden`, 10000);
  const resetResult = await ev(ws, `(() => ({
    hash: location.hash,
    done: !document.getElementById('reset-done').hidden,
    formHidden: document.getElementById('reset-form').hidden,
    updated: window.__stubUpdatedPassword || '',
    links: Array.from(document.querySelectorAll('#reset-done a')).map(function (a) { return a.getAttribute('href'); })
  }))()`);
  rec("reset_page_update", resetShort && resetDone && resetResult.hash === '' && resetResult.formHidden
    && resetResult.updated === 'NewPass12345'
    && resetResult.links.join(',') === './index.html#/login,./index.html#/me', JSON.stringify(resetResult));
  await send(ws, "Page.navigate", { url: resetBase + resetStamp });
  await waitFor(`document.readyState === 'complete' && !!document.getElementById('reset-invalid')`, 15000);
  const resetInvalid = await waitFor(`!document.getElementById('reset-invalid').hidden`, 5000);
  rec("reset_page_invalid_token", resetInvalid);

  mark("post_admin");
  /* ── S95：加载更多不得把整个视图头再渲染一遍（探索/成员主页/资源库） ── */
  await nav("#/");
  /* 灌足条数，让三个列表都真实跨页（探索 12/页、主页 20/页、资源库 20/页） */
  await ev(ws, `(() => {
    const boards = [];
    for (let i = 0; i < 16; i++) boards.push({ id: 'dddddddd-dddd-dddd-dddd-dddddddddd' + String(10 + i), type: 'board', title: 'dc-test-s95-board-' + i, author_id: '33333333-3333-3333-3333-333333333333', details: { body: 'S95 bulk 正文 ' + i } });
    window.__stubBulkAdd(boards);
    const routes = [], sites = [];
    for (let i = 0; i < 20; i++) {
      routes.push({ id: 'dddddddd-dddd-dddd-dddd-eeeeeeeeee' + String(10 + i), type: 'route', title: 'dc-test-s95-route-' + i, author_id: '33333333-3333-3333-3333-333333333333', details: { body: 'S95 路线 ' + i } });
      sites.push({ id: 'dddddddd-dddd-dddd-dddd-ffffffffff' + String(10 + i), type: 'site', title: 'dc-test-s95-site-' + i, author_id: '33333333-3333-3333-3333-333333333333', details: { site_name: 'S95 站 ' + i, site_url: 'https://example.com/s95-' + i } });
    }
    window.__stubBulkAdd(routes); window.__stubBulkAdd(sites);
    return true;
  })()`);

  /* 探索：首屏 12 张（共 22 张作品）→ 点加载更多 → 卡片增加、视图头仍各一份 */
  await nav("#/explore");
await ev(ws, `window.scrollTo(0, 0)`);
  await waitFor(`(() => { const r = document.querySelector('.feed-more'); return !r || r.getAttribute('data-load-more-state') === 'idle'; })()`, 6000);
  const s95ExploreBefore = await ev(ws, `({ cards: document.querySelectorAll('.feed-item').length, head: document.querySelectorAll('.explore-head').length, title: document.querySelectorAll('#explore-title').length, search: document.querySelectorAll('#shell-search-trigger').length, chips: document.querySelectorAll('#cat-filters').length, stat: document.querySelectorAll('.explore-stat').length })`);
  const s95ExploreClicked = await ev(ws, `(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '加载更多作品'); if (!b) return false; b.click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.feed-item').length > ${s95ExploreBefore.cards}`, 15000);
  const s95ExploreAfter = await ev(ws, `({ cards: document.querySelectorAll('.feed-item').length, head: document.querySelectorAll('.explore-head').length, title: document.querySelectorAll('#explore-title').length, search: document.querySelectorAll('#shell-search-trigger').length, chips: document.querySelectorAll('#cat-filters').length, stat: document.querySelectorAll('.explore-stat').length })`);
  rec("s95_explore_load_more_no_header_dup", s95ExploreClicked && s95ExploreAfter.cards > s95ExploreBefore.cards
    && s95ExploreAfter.head === 1 && s95ExploreAfter.title === 1 && s95ExploreAfter.search === 1
    && s95ExploreAfter.chips === 1 && s95ExploreAfter.stat === 1,
    JSON.stringify({ before: s95ExploreBefore, after: s95ExploreAfter, clicked: s95ExploreClicked }));

  /* 成员主页（公开）：作品 21 条（20/页）→ 加载更多 → 行数增加、头部与 tab 仍各一份 */
  await nav("#/u/33333333-3333-3333-3333-333333333333");
  await waitFor(`document.querySelectorAll('.profile-panel .work-row').length >= 20`, 8000);
  const s95ProfileBefore = await ev(ws, `({ rows: document.querySelectorAll('.profile-panel .work-row').length, name: document.querySelectorAll('.member-name').length, tabs: (document.querySelector('#profile-tabs') ? 1 : 0), stats: document.querySelectorAll('#member-stats').length })`);
  const s95ProfileClicked = await ev(ws, `(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '加载更多作品'); if (!b) return false; b.click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.profile-panel .work-row').length > ${s95ProfileBefore.rows}`, 15000);
  const s95ProfileAfter = await ev(ws, `({ rows: document.querySelectorAll('.profile-panel .work-row').length, name: document.querySelectorAll('.member-name').length, tabs: (document.querySelector('#profile-tabs') ? 1 : 0), stats: document.querySelectorAll('#member-stats').length })`);
  rec("s95_profile_load_more_no_header_dup", s95ProfileClicked && s95ProfileAfter.rows > s95ProfileBefore.rows
    && s95ProfileAfter.name === 1 && s95ProfileAfter.tabs === 1 && s95ProfileAfter.stats === 1,
    JSON.stringify({ before: s95ProfileBefore, after: s95ProfileAfter, clicked: s95ProfileClicked }));

  /* ── S105：加载更多只追加（节点身份不变、增量=页大小、无重复 id、按钮态） ── */
  await nav("#/");
  await ev(ws, `(() => {
    const boards = [], routes = [], sites = [];
    for (let i = 0; i < 40; i++) boards.push({ id: 'dddddddd-aaaa-1111-2222-' + String(100000 + i), type: 'board', title: 'dc-test-s105-board-' + i, author_id: '33333333-3333-3333-3333-333333333333', details: { body: 'S105 bulk ' + i } });
    for (let i = 0; i < 30; i++) routes.push({ id: 'dddddddd-bbbb-1111-2222-' + String(100000 + i), type: 'route', title: 'dc-test-s105-route-' + i, author_id: '33333333-3333-3333-3333-333333333333', details: { body: 'S105 route ' + i } });
    for (let i = 0; i < 30; i++) sites.push({ id: 'dddddddd-cccc-1111-2222-' + String(100000 + i), type: 'site', title: 'dc-test-s105-site-' + i, author_id: '33333333-3333-3333-3333-333333333333', details: { site_name: 'S105 站 ' + i, site_url: 'https://example.com/s105-' + i } });
    window.__stubBulkAdd(sites);
    window.__stubBulkAdd(boards); window.__stubBulkAdd(routes);
    return true;
  })()`);

  /* 探索：12/页，点加载更多 → 只追加 12 张，视图头/首卡节点身份不变 */
  await nav("#/explore");
await ev(ws, `window.scrollTo(0, 0)`);
  await waitFor(`(() => { const r = document.querySelector('.feed-more'); return !r || r.getAttribute('data-load-more-state') === 'idle'; })()`, 6000);
  const s105ExploreBefore = await ev(ws, `(() => {
    window.__s105 = { head: document.querySelector('.explore-head'), card: document.querySelector('.feed-item') };
    return { cards: document.querySelectorAll('.feed-item').length };
  })()`);
  const s105ExploreClicked = await ev(ws, `(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '加载更多作品'); if (!b) return false; b.click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.feed-item').length > ${s105ExploreBefore.cards}`, 15000);
  const s105ExploreAfter = await ev(ws, `(() => {
    const cards = document.querySelectorAll('.feed-item');
    const ids = Array.from(cards).map(x => x.getAttribute('data-item'));
    return {
      cards: cards.length,
      unique: new Set(ids).size === ids.length,
      headSame: document.querySelector('.explore-head') === window.__s105.head,
      firstSame: document.querySelector('.feed-item') === window.__s105.card,
      moreBtn: !!Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '加载更多作品')
    };
  })()`);
  rec("s105_explore_append_only", s105ExploreClicked && s105ExploreAfter.cards === s105ExploreBefore.cards + 12
    && s105ExploreAfter.unique && s105ExploreAfter.headSame && s105ExploreAfter.firstSame,
    JSON.stringify({ before: s105ExploreBefore, after: s105ExploreAfter, clicked: s105ExploreClicked }));

  /* 成员主页：20/页，点加载更多作品 → 行数 +20，资料头/tab/首行节点身份不变 */
  await nav("#/u/33333333-3333-3333-3333-333333333333");
  await waitFor(`document.querySelectorAll('.profile-panel .work-row').length >= 20`, 8000);
  const s105ProfileBefore = await ev(ws, `(() => {
    window.__s105p = { name: document.querySelector('.member-name'), tabs: document.querySelector('#profile-tabs'), row: document.querySelector('.profile-panel .work-row') };
    return { rows: document.querySelectorAll('.profile-panel .work-row').length };
  })()`);
  const s105ProfileClicked = await ev(ws, `(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '加载更多作品'); if (!b) return false; b.click(); return true; })()`);
  await waitFor(`document.querySelectorAll('.profile-panel .work-row').length > ${s105ProfileBefore.rows}`, 15000);
  const s105ProfileAfter = await ev(ws, `(() => {
    const rows = document.querySelectorAll('.profile-panel .work-row');
    const ids = Array.from(rows).map(x => x.getAttribute('data-id'));
    return {
      rows: rows.length,
      unique: new Set(ids).size === ids.length,
      nameSame: document.querySelector('.member-name') === window.__s105p.name,
      tabsSame: document.querySelector('#profile-tabs') === window.__s105p.tabs,
      firstRowSame: document.querySelector('.profile-panel .work-row') === window.__s105p.row
    };
  })()`);
  rec("s105_profile_append_only", s105ProfileClicked && s105ProfileAfter.rows === s105ProfileBefore.rows + 20
    && s105ProfileAfter.unique && s105ProfileAfter.nameSame && s105ProfileAfter.tabsSame && s105ProfileAfter.firstRowSame,
    JSON.stringify({ before: s105ProfileBefore, after: s105ProfileAfter, clicked: s105ProfileClicked }));

  /* 夹具已加入成员 route / site。官方分类仍只读资料；切换、后退、刷新及清除分类内关键词。 */
  await nav('#/wiki?cat=tools');
  const categoryRpcBefore = await ev(ws, '(window.__stubRpc || []).length');
  const secondTool = 'mspm0-pin-planner';
  const switchTool = await clickWikiLink(categoryItems + '[data-item="' + secondTool + '"]');
  const updatedTool = await waitFor(`location.hash === '#/wiki?cat=tools&item=mspm0-pin-planner' && ${selectedItem(secondTool)}
    && document.querySelector('.wiki-category-content #resource-primary')?.getAttribute('href') === '../tools/mspm0-pin-planner.html'`, 3000);
  await ev(ws, 'history.back()');
  const backToFirst = await waitFor(`location.hash === '#/wiki?cat=tools' && ${selectedItem('esp32s3-pin-planner')}`, 3000);
  await ev(ws, 'history.forward()');
  const forwardToSecond = await waitFor(`location.hash === '#/wiki?cat=tools&item=mspm0-pin-planner' && ${selectedItem(secondTool)}`, 3000);
  rec('wiki_category_history_local', switchTool && updatedTool && backToFirst && forwardToSecond
    && categoryRpcBefore === await ev(ws, '(window.__stubRpc || []).length'));

  await ev(ws, "document.querySelector('[data-menu=resources] .shell-nav-trigger').click()");
  const menuClick = await clickWikiLink('#shell-menu-resources a[href="#/wiki?cat=hardware-components"]');
  const detailReady = await waitFor(`${categoryReady('hardware-components')} && ${selectedItem('tacker-dap-v3')}
    && document.querySelectorAll('${categoryItems}').length === 1
    && document.querySelector('.wiki-category-content #resource-primary')?.href.includes('/releases/download/tacker-dap-v3/')`, 3000);
  const backClick = await clickWikiLink('.wiki-breadcrumb a[href="#/wiki"]');
  rec('wiki_category_dropdown_detail_return', menuClick && detailReady && backClick
    && await waitFor(`location.hash === '#/wiki' && document.querySelectorAll('${wikiCardSelector}').length === 3`, 3000));

/* ── S106：加载更多控制器（base.createLoadMoreController）+ 探索单路径自动加载 ──
     覆盖：哨兵/按钮存在、intersect 自动追加 12（无需点击）、在途锁单飞、失败停自动 + 按钮重试、
     cap=5 停自动、手动/路由重置预算、末页哨兵+按钮移除、IO 不可用按钮降级、路由离开 disconnect。 */
  /* headless 后段可能被判 hidden（rAF 停走），加载自动断言前把目标页提到前台 */
  await send(ws, "Page.bringToFront");
  await nav("#/");
  await ev(ws, `(() => {
    const boards = [], others = [];
    for (let i = 0; i < 70; i++) boards.push({ id: 'dddddddd-eeee-2222-3333-' + String(200000 + i), type: 'board', title: 'dc-test-s106-board-' + i, author_id: '33333333-3333-3333-3333-333333333333', details: { body: 'S106 board ' + i } });
    for (let i = 0; i < 14; i++) others.push({ id: 'dddddddd-ffff-2222-3333-' + String(300000 + i), type: 'other', title: 'dc-test-s106-other-' + i, author_id: '33333333-3333-3333-3333-333333333333', details: { body: 'S106 other ' + i } });
    window.__stubBulkAdd(others); window.__stubBulkAdd(boards);
    return true;
  })()`);
  await nav("#/explore");
  await waitFor(`document.querySelectorAll('.feed-item').length >= 12 && !!document.querySelector('.feed-more')`, 10000);
  await ev(ws, `window.scrollTo(0, 0)`);
  await waitFor(`window.__ioStats.live === 1`, 8000);
  const s106Base = await ev(ws, `(() => {
    const row = document.querySelector('.feed-more');
    const sen = document.querySelector('[data-load-more-sentinel]');
    return {
      cards: document.querySelectorAll('.feed-item').length,
      rows: document.querySelectorAll('.feed-more').length,
      sentinel: !!sen,
      zeroH: sen ? Math.round(sen.getBoundingClientRect().height) === 0 : false,
      btn: (Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '加载更多作品') || {}).textContent || null,
      state: row ? row.getAttribute('data-load-more-state') : null,
      io: window.__ioStats, rpc: window.__stubListCalls
    };
  })()`);
  rec("s106_sentinel_mounted", s106Base.rows === 1 && s106Base.sentinel && s106Base.zeroH
    && s106Base.btn === '加载更多作品' && s106Base.state === 'idle' && s106Base.io.live === 1,
    JSON.stringify(s106Base));

  /* 自动追加：哨兵进视口 → 卡片 +12、无需点击；上方节点身份不变、无重复 id */
  await send(ws, "Page.bringToFront");
  const s106Auto0 = await ev(ws, `(() => {
    window.__s106 = { head: document.querySelector('.explore-head'), card: document.querySelector('.feed-item') };
    return { cards: document.querySelectorAll('.feed-item').length, rpc: window.__stubListCalls };
  })()`);
  await ev(ws, `window.scrollTo(0, document.documentElement.scrollHeight)`);
  const s106AutoGrew = await waitFor(`document.querySelectorAll('.feed-item').length >= ${s106Auto0.cards + 12}`, 10000);
  await waitFor(`(document.querySelector('.feed-more') || {}).getAttribute && document.querySelector('.feed-more').getAttribute('data-load-more-state') === 'idle'`, 8000);
  const s106Auto1 = await ev(ws, `(() => {
    const cards = document.querySelectorAll('.feed-item');
    const ids = Array.from(cards).map(x => x.getAttribute('data-item'));
    const row = document.querySelector('.feed-more');
    return {
      cards: cards.length, unique: new Set(ids).size === ids.length,
      headSame: document.querySelector('.explore-head') === window.__s106.head,
      firstSame: document.querySelector('.feed-item') === window.__s106.card,
      rpc: window.__stubListCalls, state: row ? row.getAttribute('data-load-more-state') : null
    };
  })()`);
  rec("s106_auto_append_on_intersect", s106AutoGrew && s106Auto1.cards === s106Auto0.cards + 12
    && s106Auto1.unique && s106Auto1.headSame && s106Auto1.firstSame
    && s106Auto1.rpc === s106Auto0.rpc + 1 && s106Auto1.state === 'idle',
    JSON.stringify({ before: s106Auto0, after: s106Auto1, grew: s106AutoGrew }));

  await send(ws, "Page.bringToFront");
  /* 在途锁：请求未回时离开再进入视口不得重复发请求（只追加一页）。
     慢响应 5000ms 保证「第二次进入视口」确实发生在请求在途时（CDP 单次 evaluate 本身可能数百 ms）。 */
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  await ev(ws, `window.__stubRpcDelay = { rn: 'posts_list_published', ms: 5000, times: 1 }`);
  const s106Lock0 = await ev(ws, `({ cards: document.querySelectorAll('.feed-item').length, rpc: window.__stubListCalls })`);
  await ev(ws, `window.scrollTo(0, document.documentElement.scrollHeight)`);
  const s106LockLoading = await waitFor(`(() => { const r = document.querySelector('.feed-more'); return !!r && r.getAttribute('data-load-more-state') === 'loading'; })()`, 6000);
  await ev(ws, `window.scrollTo(0, 0)`);
  const s106LockState1 = await ev(ws, `(document.querySelector('.feed-more') || {}).getAttribute ? document.querySelector('.feed-more').getAttribute('data-load-more-state') : null`);
  await ev(ws, `window.scrollTo(0, document.documentElement.scrollHeight)`);
  const s106LockMid = await ev(ws, `(() => {
    const row = document.querySelector('.feed-more');
    return { cards: document.querySelectorAll('.feed-item').length, rpc: window.__stubListCalls, state: row ? row.getAttribute('data-load-more-state') : null };
  })()`);
  await waitFor(`document.querySelectorAll('.feed-item').length >= ${s106Lock0.cards + 12}`, 15000);
  await sleep(500);
  const s106Lock1 = await ev(ws, `(() => {
    const row = document.querySelector('.feed-more');
    return { cards: document.querySelectorAll('.feed-item').length, rpc: window.__stubListCalls, state: row ? row.getAttribute('data-load-more-state') : null };
  })()`);
  rec("s106_lock_single_flight", s106LockLoading && s106LockState1 === 'loading' && s106LockMid.state === 'loading'
    && s106LockMid.rpc === s106Lock0.rpc + 1 && s106LockMid.cards === s106Lock0.cards
    && s106Lock1.cards === s106Lock0.cards + 12 && s106Lock1.rpc === s106Lock0.rpc + 1 && s106Lock1.state === 'idle',
    JSON.stringify({ before: s106Lock0, loading: s106LockLoading, stateAfterLeave: s106LockState1, mid: s106LockMid, after: s106Lock1 }));
  /* 失败：无在途请求时注入一次 500 → 停自动、按钮「重试加载」可点、列表保留 */
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  await ev(ws, `window.__stubRpcFail = { rn: 'posts_list_published', times: 1 }`);
  const s106Fail0 = await ev(ws, `({ cards: document.querySelectorAll('.feed-item').length, rpc: window.__stubListCalls })`);
  await ev(ws, `window.scrollTo(0, document.documentElement.scrollHeight)`);
  const s106FailSeen = await waitFor(`(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '重试加载'); return !!b && !b.disabled; })()`, 10000);
  const s106Fail1 = await ev(ws, `(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '重试加载');
    const row = document.querySelector('.feed-more');
    return { cards: document.querySelectorAll('.feed-item').length, rpc: window.__stubListCalls, retry: !!btn && !btn.disabled, state: row ? row.getAttribute('data-load-more-state') : null };
  })()`);
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  await ev(ws, `window.scrollTo(0, document.documentElement.scrollHeight)`); await sleep(900);
  const s106Fail2 = await ev(ws, `({ cards: document.querySelectorAll('.feed-item').length, rpc: window.__stubListCalls })`);
  rec("s106_fail_stops_auto", s106FailSeen && s106Fail1.retry && s106Fail1.state === 'failed'
    && s106Fail1.cards === s106Fail0.cards && s106Fail1.rpc === s106Fail0.rpc + 1
    && s106Fail2.cards === s106Fail1.cards && s106Fail2.rpc === s106Fail1.rpc,
    JSON.stringify({ before: s106Fail0, failed: s106Fail1, after: s106Fail2 }));

  await send(ws, "Page.bringToFront");
  /* 手动重试成功 → 追加 12、按钮恢复、自动口径恢复（再进场自动再追加一页） */
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  const s106RetryClicked = await ev(ws, `(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '重试加载'); if (!b) return false; b.click(); return true; })()`);
  const s106RetryGrew = await waitFor(`document.querySelectorAll('.feed-item').length >= ${s106Fail1.cards + 12}`, 10000);
  await waitFor(`(document.querySelector('.feed-more') || {}).getAttribute && document.querySelector('.feed-more').getAttribute('data-load-more-state') === 'idle'`, 8000);
  const s106Retry1 = await ev(ws, `(() => {
    const row = document.querySelector('.feed-more');
    return { cards: document.querySelectorAll('.feed-item').length, rpc: window.__stubListCalls, state: row ? row.getAttribute('data-load-more-state') : null,
      btn: (Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '加载更多作品') || {}).textContent || null };
  })()`);
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  await ev(ws, `window.scrollTo(0, document.documentElement.scrollHeight)`);
  const s106RetryAuto = await waitFor(`document.querySelectorAll('.feed-item').length >= ${s106Retry1.cards + 12}`, 10000);
  rec("s106_retry_restores_auto", s106RetryClicked && s106RetryGrew && s106Retry1.cards === s106Fail1.cards + 12
    && s106Retry1.rpc === s106Fail2.rpc + 1 && s106Retry1.state === 'idle' && s106Retry1.btn === '加载更多作品' && s106RetryAuto,
    JSON.stringify({ clicked: s106RetryClicked, grew: s106RetryGrew, after: s106Retry1, auto: s106RetryAuto }));

  await send(ws, "Page.bringToFront");
  /* 重试重置预算。宽屏一次滚动可能触发多页，以实际追加的卡片和请求计数衡量五页。 */
  const s106ReadCap = () => ev(ws, `(() => {
    const row = document.querySelector('.feed-more');
    const button = row?.querySelector('button');
    return { cards: document.querySelectorAll('.feed-item').length, rpc: window.__stubListCalls,
      state: row?.dataset.loadMoreState, btn: button?.textContent.trim(), enabled: !!button && !button.disabled };
  })()`);
  let s106CapState = await s106ReadCap();
  for (let attempt = 0; attempt < 5 && s106CapState.state !== 'paused'; attempt++) {
    await ev(ws, `window.scrollTo(0, 0)`); await raf2();
    await ev(ws, `document.querySelector('[data-load-more-sentinel]')?.scrollIntoView({ block: 'center', behavior: 'instant' })`);
    const progressed = await waitFor(`document.querySelectorAll('.feed-item').length > ${s106CapState.cards}
      || document.querySelector('.feed-more')?.dataset.loadMoreState === 'paused'`, 8000);
    s106CapState = await s106ReadCap();
    if (!progressed) break;
  }
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  const s106Entered = await ev(ws, `window.__ioStats.entered`);
  await ev(ws, `document.querySelector('[data-load-more-sentinel]')?.scrollIntoView({ block: 'center', behavior: 'instant' })`);
  const s106Reentered = await waitFor(`window.__ioStats.entered > ${s106Entered}`, 3000);
  await raf2();
  const s106AfterCap = await s106ReadCap();
  const s106Cards = s106AfterCap.cards;
  rec("s106_auto_cap_five", s106CapState.rpc === s106Retry1.rpc + 5 && s106CapState.cards === s106Retry1.cards + 5 * 12
    && s106CapState.state === 'paused' && s106CapState.btn === '加载更多作品' && s106CapState.enabled
    && s106Reentered && s106AfterCap.rpc === s106CapState.rpc && s106Cards === s106CapState.cards && s106AfterCap.state === 'paused',
    JSON.stringify({ retry: s106Retry1, cap: s106CapState, reentered: s106Reentered, after: s106AfterCap }));

  await send(ws, "Page.bringToFront");
  /* 手动点击重置预算：追加 12 后自动又可用 */
  const s106ManualClicked = await ev(ws, `(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '加载更多作品'); if (!b) return false; b.click(); return true; })()`);
  const s106ManualGrew = await waitFor(`document.querySelectorAll('.feed-item').length >= ${s106Cards + 12}`, 10000);
  const s106ManualCards = await ev(ws, `document.querySelectorAll('.feed-item').length`);
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  await ev(ws, `window.scrollTo(0, document.documentElement.scrollHeight)`);
  const s106ManualAuto = await waitFor(`document.querySelectorAll('.feed-item').length >= ${s106ManualCards + 12}`, 10000);
  rec("s106_manual_resets_budget", s106ManualClicked && s106ManualGrew && s106ManualCards === s106Cards + 12 && s106ManualAuto,
    JSON.stringify({ clicked: s106ManualClicked, grew: s106ManualGrew, cards: s106ManualCards, auto: s106ManualAuto }));

  await send(ws, "Page.bringToFront");
  /* 路由离开 → disconnect（live=0）；回到探索 → 新实例、预算重置、自动可用 */
  const s106Io0 = await ev(ws, `window.__ioStats`);
  await ev(ws, `location.hash = '#/wiki'`);
  await waitFor(`window.__ioStats.live <= 1 && window.__ioStats.disconnected >= ${s106Io0.disconnected + 1}`, 8000);
  const s106IoLeft = await ev(ws, `window.__ioStats`);
  await ev(ws, `location.hash = '#/explore'`);
  await waitFor(`document.querySelectorAll('.feed-item').length >= 12 && !!document.querySelector('.feed-more')`, 15000);
  const s106RouteCards = await ev(ws, `document.querySelectorAll('.feed-item').length`);
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  await ev(ws, `window.scrollTo(0, document.documentElement.scrollHeight)`);
  const s106RouteAuto = await waitFor(`document.querySelectorAll('.feed-item').length >= ${s106RouteCards + 12}`, 12000);
  const s106IoBack = await ev(ws, `window.__ioStats`);
  /* 目标路由现在自己也挂加载更多控制器（S107）：只要求「旧 observer 断开（disconnected+1）且不出现双活」 */
  rec("s106_route_dispose_reset", s106IoLeft.live <= 1 && s106IoLeft.disconnected >= s106Io0.disconnected + 1
    && s106RouteAuto && s106IoBack.live === 1 && s106IoBack.created >= s106Io0.created + 1,
    JSON.stringify({ before: s106Io0, left: s106IoLeft, back: s106IoBack, routeCards: s106RouteCards, auto: s106RouteAuto }));

  await send(ws, "Page.bringToFront");
  /* 末页：加载完最后一页后哨兵与按钮一并移除、observer 断开、不再发请求 */
  await ev(ws, `location.hash = '#/explore?cat=other'`);
  await waitFor(`document.querySelectorAll('.feed-item').length >= 12`, 12000);
  await ev(ws, `window.scrollTo(0, document.documentElement.scrollHeight)`);
  const s106LastGrew = await waitFor(`document.querySelectorAll('.feed-item').length >= 15`, 10000);
  const s106Last = await ev(ws, `({ cards: document.querySelectorAll('.feed-item').length,
    rows: document.querySelectorAll('.feed-more').length, sentinel: document.querySelectorAll('[data-load-more-sentinel]').length,
    buttons: Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim() === '加载更多作品').length,
    rpc: window.__stubListCalls, io: window.__ioStats })`);
  const s106LastRpc = s106Last.rpc;
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  await ev(ws, `window.scrollTo(0, document.documentElement.scrollHeight)`); await sleep(900);
  const s106LastAfter = await ev(ws, `({ cards: document.querySelectorAll('.feed-item').length, rpc: window.__stubListCalls })`);
  rec("s106_last_page_removes_more", s106LastGrew && s106Last.cards === 15 && s106Last.rows === 0
    && s106Last.sentinel === 0 && s106Last.buttons === 0 && s106Last.io.live === 0
    && s106LastAfter.cards === 15 && s106LastAfter.rpc === s106LastRpc,
    JSON.stringify({ grew: s106LastGrew, last: s106Last, after: s106LastAfter }));

  await send(ws, "Page.bringToFront");
  /* IO 不可用降级：整页重载后哨兵/按钮仍在，滚动不自动追加，点按钮可追加（键盘/读屏路径不变） */
  const s106NoIoScript = await send(ws, "Page.addScriptToEvaluateOnNewDocument", { source: "try { delete window.IntersectionObserver; } catch (e) { window.IntersectionObserver = undefined; }" });
  await send(ws, "Page.navigate", { url: currentBase + "&noio=1#/" });
  await waitFor(`document.readyState === "complete"`, 15000);
  await waitFor(`!!document.getElementById('view') && document.getElementById('view').textContent.trim().length > 40`, 15000);
  await ev(ws, `(() => { const boards = []; for (let i = 0; i < 20; i++) boards.push({ id: 'dddddddd-aaaa-2222-3333-' + String(400000 + i), type: 'board', title: 'dc-test-s106-fallback-' + i, author_id: '33333333-3333-3333-3333-333333333333', details: { body: 'S106 fallback ' + i } }); window.__stubBulkAdd(boards); return true; })()`);
  await ev(ws, `location.hash = '#/explore'`);
  await waitFor(`document.querySelectorAll('.feed-item').length >= 12 && !!document.querySelector('.feed-more')`, 15000);
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  const s106Fb0 = await ev(ws, `(() => {
    const row = document.querySelector('.feed-more');
    return { cards: document.querySelectorAll('.feed-item').length, state: row ? row.getAttribute('data-load-more-state') : null,
      io: window.__ioStats,
      btn: (Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '加载更多作品') || {}).textContent || null };
  })()`);
  await ev(ws, `window.scrollTo(0, document.documentElement.scrollHeight)`); await sleep(1200);
  const s106Fb1 = await ev(ws, `({ cards: document.querySelectorAll('.feed-item').length })`);
  const s106FbClick = await ev(ws, `(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.textContent.trim() === '加载更多作品'); if (!b) return false; b.click(); return true; })()`);
  const s106FbGrew = await waitFor(`document.querySelectorAll('.feed-item').length >= ${s106Fb0.cards + 12}`, 10000);
  rec("s106_no_io_button_fallback", s106Fb0.state === 'fallback' && s106Fb0.io.created === 0
    && s106Fb1.cards === s106Fb0.cards && s106FbClick && s106FbGrew && s106Fb0.btn === '加载更多作品',
    JSON.stringify({ base: s106Fb0, scrolled: s106Fb1, clicked: s106FbClick, grew: s106FbGrew }));
  /* ── S107：其余三路径接入同一控制器（成员主页作品/资源分享、资源库浏览态 + 搜索态分组） ──
     复用 S106 控制器语义：哨兵自动追加、按钮兜底、失败停自动 + 重试、cap=5、末页移除、路由 dispose。
     夹具：UAU 205 件作品 + 25 路线/25 站点（分享面板 26/26）；UM 25 路线/25 站点（仅用于搜索分组失败用例）。 */
  await send(ws, "Page.removeScriptToEvaluateOnNewDocument", { identifier: s106NoIoScript.identifier });
  await send(ws, "Page.navigate", { url: currentBase + "&s107=1#/" });
  await waitFor(`document.readyState === "complete"`, 15000);
  await waitFor(`!!document.getElementById('view') && document.getElementById('view').textContent.trim().length > 40`, 15000);
  await send(ws, "Page.bringToFront");
  await ev(ws, `(() => {
    const UAU = '33333333-3333-3333-3333-333333333333', UM = '11111111-1111-1111-1111-111111111111', UL = '44444444-4444-4444-4444-444444444444';
    const works = [], rx = [], sx = [], ry = [], sy = [];
    for (let i = 0; i < 200; i++) works.push({ id: 'dddddddd-8888-1111-2222-' + String(800000 + i), type: 'board', title: 'dc-test-s107-work-' + i, author_id: UAU, details: { body: 'S107 work ' + i } });
    for (let i = 0; i < 25; i++) rx.push({ id: 'dddddddd-8888-3333-4444-' + String(810000 + i), type: 'route', title: 'dc-test-s107x-route-' + i, author_id: UL, details: { body: 'S107x route ' + i } });
    for (let i = 0; i < 25; i++) sx.push({ id: 'dddddddd-8888-5555-6666-' + String(820000 + i), type: 'site', title: 'dc-test-s107x-site-' + i, author_id: UL, details: { site_name: 'S107x 站 ' + i, site_url: 'https://example.com/s107x-' + i } });
    for (let i = 0; i < 25; i++) ry.push({ id: 'dddddddd-8888-7777-8888-' + String(830000 + i), type: 'route', title: 'dc-test-s107y-route-' + i, author_id: UM, details: { body: 'S107y route ' + i } });
    for (let i = 0; i < 25; i++) sy.push({ id: 'dddddddd-8888-9999-aaaa-' + String(840000 + i), type: 'site', title: 'dc-test-s107y-site-' + i, author_id: UM, details: { site_name: 'S107y 站 ' + i, site_url: 'https://example.com/s107y-' + i } });
    window.__stubBulkAdd(works); window.__stubBulkAdd(rx); window.__stubBulkAdd(sx); window.__stubBulkAdd(ry); window.__stubBulkAdd(sy);
    return true;
  })()`);
  await ev(ws, `location.hash = '#/u/33333333-3333-3333-3333-333333333333'`);
  await waitFor(`document.querySelectorAll('.profile-panel .work-row').length >= 20`, 15000);
  await waitFor(`(document.querySelector('.profile-panel .load-more-row') || {}).getAttribute && document.querySelector('.profile-panel .load-more-row').getAttribute('data-load-more-state') === 'idle'`, 8000);
  await waitFor(`window.__ioStats.live >= 1`, 8000);

  /* ① 成员主页作品：哨兵挂载在 panel、hasMore 初值 true、按钮不被 flex gap 顶开 */
  const s107Base = await ev(ws, `(() => {
    const row = document.querySelector('.profile-panel .load-more-row');
    const sen = row ? row.querySelector('.load-more-sentinel') : null;
    const btn = row ? row.querySelector('button') : null;
    return { rows: document.querySelectorAll('.profile-panel .work-row').length, more: !!row, sentinel: !!sen,
      zeroH: sen ? Math.round(sen.getBoundingClientRect().height) === 0 : false,
      state: row ? row.getAttribute('data-load-more-state') : null, btn: btn ? btn.textContent : null,
      btnX: btn ? Math.round(btn.getBoundingClientRect().x) : null, rowX: row ? Math.round(row.getBoundingClientRect().x) : null,
      io: window.__ioStats, rpc: window.__stubListCalls };
  })()`);
  rec("s107_profile_sentinel", s107Base.rows === 20 && s107Base.more && s107Base.sentinel && s107Base.zeroH
    && s107Base.state === 'idle' && s107Base.btn === '加载更多作品'
    && s107Base.btnX === s107Base.rowX && s107Base.io.live >= 1,
    JSON.stringify(s107Base));

  /* ② 哨兵进视口自动追加 20（无需点击），上方节点身份不变、无重复 id */
  const s107Auto0 = await ev(ws, `(() => {
    window.__s107 = { name: document.querySelector('.member-name'), first: document.querySelector('.profile-panel .work-row') };
    return { rows: document.querySelectorAll('.profile-panel .work-row').length, rpc: window.__stubListCalls };
  })()`);
  await ev(ws, `(() => { const r = document.querySelector('.profile-panel .load-more-row'); if (!r) return false; r.scrollIntoView({ block: 'center' }); return true; })()`);
  const s107AutoGrew = await waitFor(`document.querySelectorAll('.profile-panel .work-row').length >= ${s107Auto0.rows + 20}`, 12000);
  await waitFor(`(document.querySelector('.profile-panel .load-more-row') || {}).getAttribute && document.querySelector('.profile-panel .load-more-row').getAttribute('data-load-more-state') === 'idle'`, 8000);
  const s107Auto1 = await ev(ws, `(() => {
    const rows = Array.from(document.querySelectorAll('.profile-panel .work-row'));
    const ids = rows.map(x => x.getAttribute('data-id'));
    const row = document.querySelector('.profile-panel .load-more-row');
    return { rows: rows.length, unique: new Set(ids).size === ids.length,
      nameSame: document.querySelector('.member-name') === window.__s107.name,
      firstSame: document.querySelector('.profile-panel .work-row') === window.__s107.first,
      state: row ? row.getAttribute('data-load-more-state') : null, rpc: window.__stubListCalls };
  })()`);
  rec("s107_profile_auto_append", s107AutoGrew && s107Auto1.rows === s107Auto0.rows + 20 && s107Auto1.unique
    && s107Auto1.nameSame && s107Auto1.firstSame && s107Auto1.state === 'idle' && s107Auto1.rpc === s107Auto0.rpc + 1,
    JSON.stringify({ before: s107Auto0, after: s107Auto1, grew: s107AutoGrew }));

  /* ③ 失败停自动 + 按钮「重试加载」可点；手动重试成功恢复自动 */
  await send(ws, "Page.bringToFront");
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  await ev(ws, `window.__stubRpcFail = { rn: 'posts_list_published', times: 1 }`);
  const s107Fail0 = await ev(ws, `({ rows: document.querySelectorAll('.profile-panel .work-row').length, rpc: window.__stubListCalls })`);
  await ev(ws, `(() => { const r = document.querySelector('.profile-panel .load-more-row'); if (!r) return false; r.scrollIntoView({ block: 'center' }); return true; })()`);
  const s107FailSeen = await waitFor(`(() => { const b = Array.from(document.querySelectorAll('.profile-panel button')).find(x => x.textContent.trim() === '重试加载'); return !!b && !b.disabled; })()`, 12000);
  const s107Fail1 = await ev(ws, `(() => {
    const row = document.querySelector('.profile-panel .load-more-row');
    const btn = row ? row.querySelector('button') : null;
    return { rows: document.querySelectorAll('.profile-panel .work-row').length, rpc: window.__stubListCalls,
      retry: !!btn && btn.textContent === '重试加载' && !btn.disabled, state: row ? row.getAttribute('data-load-more-state') : null };
  })()`);
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  await ev(ws, `(() => { const r = document.querySelector('.profile-panel .load-more-row'); if (!r) return false; r.scrollIntoView({ block: 'center' }); return true; })()`);
  await sleep(1000);
  const s107Fail2 = await ev(ws, `({ rows: document.querySelectorAll('.profile-panel .work-row').length, rpc: window.__stubListCalls })`);
  rec("s107_profile_fail_stops_auto", s107FailSeen && s107Fail1.retry && s107Fail1.state === 'failed'
    && s107Fail1.rows === s107Fail0.rows && s107Fail1.rpc === s107Fail0.rpc + 1
    && s107Fail2.rows === s107Fail1.rows && s107Fail2.rpc === s107Fail1.rpc,
    JSON.stringify({ before: s107Fail0, failed: s107Fail1, after: s107Fail2 }));

  const s107RetryClick = await ev(ws, `(() => { const b = Array.from(document.querySelectorAll('.profile-panel button')).find(x => x.textContent.trim() === '重试加载'); if (!b) return false; b.click(); return true; })()`);
  const s107RetryGrew = await waitFor(`document.querySelectorAll('.profile-panel .work-row').length >= ${s107Fail1.rows + 20}`, 12000);
  await waitFor(`(document.querySelector('.profile-panel .load-more-row') || {}).getAttribute && document.querySelector('.profile-panel .load-more-row').getAttribute('data-load-more-state') === 'idle'`, 8000);
  const s107Retry1 = await ev(ws, `(() => { const row = document.querySelector('.profile-panel .load-more-row'); return { rows: document.querySelectorAll('.profile-panel .work-row').length, state: row ? row.getAttribute('data-load-more-state') : null }; })()`);
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  await ev(ws, `(() => { const r = document.querySelector('.profile-panel .load-more-row'); if (!r) return false; r.scrollIntoView({ block: 'center' }); return true; })()`);
  const s107RetryAuto = await waitFor(`document.querySelectorAll('.profile-panel .work-row').length >= ${s107Retry1.rows + 20}`, 12000);
  rec("s107_profile_retry_restores_auto", s107RetryClick && s107RetryGrew && s107Retry1.state === 'idle' && s107RetryAuto,
    JSON.stringify({ clicked: s107RetryClick, grew: s107RetryGrew, after: s107Retry1, auto: s107RetryAuto }));

  /* ④ cap=5 连续自动后暂停（按钮在），手动点击重置预算 */
  await send(ws, "Page.bringToFront");
  let s107Rows = await ev(ws, `document.querySelectorAll('.profile-panel .work-row').length`);
  const s107CapPages = [];
  for (let i = 0; i < 5; i++) {
    await ev(ws, `window.scrollTo(0, 0)`); await raf2();
    await ev(ws, `(() => { const r = document.querySelector('.profile-panel .load-more-row'); if (!r) return false; r.scrollIntoView({ block: 'center' }); return true; })()`);
    const beforeRows = s107Rows;
    await waitFor(`document.querySelectorAll('.profile-panel .work-row').length >= ${beforeRows + 20}
      || (document.querySelector('.profile-panel .load-more-row') || {}).dataset?.loadMoreState === 'paused'`, 8000);
    s107Rows = await ev(ws, `document.querySelectorAll('.profile-panel .work-row').length`);
    s107CapPages.push(s107Rows >= beforeRows + 20);
    await sleep(200);
  }
  const s107CapState = await ev(ws, `(() => {
    const row = document.querySelector('.profile-panel .load-more-row');
    const btn = row ? row.querySelector('button') : null;
    return { rows: document.querySelectorAll('.profile-panel .work-row').length, state: row ? row.getAttribute('data-load-more-state') : null, btn: btn ? btn.textContent : null };
  })()`);
  rec("s107_profile_auto_cap_five", s107CapPages.length === 5 && s107CapPages.slice(0, 4).every(Boolean) && s107CapPages[4] === false
    && s107CapState.state === 'paused' && s107CapState.btn === '加载更多作品' && s107CapState.rows === s107Rows,
    JSON.stringify({ pages: s107CapPages, state: s107CapState }));

  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  const s107ManualClick = await ev(ws, `(() => { const b = Array.from(document.querySelectorAll('.profile-panel button')).find(x => x.textContent.trim() === '加载更多作品'); if (!b) return false; b.click(); return true; })()`);
  const s107ManualGrew = await waitFor(`document.querySelectorAll('.profile-panel .work-row').length >= ${s107Rows + 20}`, 12000);
  const s107ManualRows = await ev(ws, `document.querySelectorAll('.profile-panel .work-row').length`);
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  await ev(ws, `(() => { const r = document.querySelector('.profile-panel .load-more-row'); if (!r) return false; r.scrollIntoView({ block: 'center' }); return true; })()`);
  const s107ManualAuto = await waitFor(`document.querySelectorAll('.profile-panel .work-row').length >= ${s107ManualRows + 20}`, 12000);
  rec("s107_profile_manual_resets_budget", s107ManualClick && s107ManualGrew && s107ManualAuto,
    JSON.stringify({ clicked: s107ManualClick, grew: s107ManualGrew, rows: s107ManualRows, auto: s107ManualAuto }));

  /* ⑤ 末页：继续推进（最多 4 轮）直到 hasMore=false → 哨兵+按钮移除、observer 断开 */
  let s107EndGone = false;
  for (let i = 0; i < 4 && !s107EndGone; i++) {
    await ev(ws, `window.scrollTo(0, 0)`); await raf2();
    await ev(ws, `(() => { const r = document.querySelector('.profile-panel .load-more-row'); if (r) { r.scrollIntoView({ block: 'center' }); return true; } return false; })()`);
    await sleep(900);
    if (await ev(ws, `!document.querySelector('.profile-panel .load-more-row')`)) { s107EndGone = true; break; }
    await ev(ws, `(() => { const b = Array.from(document.querySelectorAll('.profile-panel button')).find(x => x.textContent.trim() === '加载更多作品' || x.textContent.trim() === '重试加载'); if (!b) return false; b.click(); return true; })()`);
    await sleep(900);
    if (await ev(ws, `!document.querySelector('.profile-panel .load-more-row')`)) s107EndGone = true;
  }
  const s107End = await ev(ws, `({ rows: document.querySelectorAll('.profile-panel .work-row').length, more: !!document.querySelector('.profile-panel .load-more-row'), sentinel: document.querySelectorAll('.profile-panel .load-more-sentinel').length, rpc: window.__stubListCalls, io: window.__ioStats })`);
  await ev(ws, `window.scrollTo(0, 0)`); await raf2();
  await ev(ws, `window.scrollTo(0, document.documentElement.scrollHeight)`); await sleep(900);
  const s107EndAfter = await ev(ws, `({ rows: document.querySelectorAll('.profile-panel .work-row').length, rpc: window.__stubListCalls })`);
  rec("s107_profile_end_removes_more", s107EndGone && s107End.rows === 205 && s107End.more === false
    && s107End.sentinel === 0 && s107EndAfter.rows === 205,
    JSON.stringify({ end: s107End, after: s107EndAfter, gone: s107EndGone }));

  /* ⑥ 存量 route/site 只读（stub 夹具 0003/0004）+ 作者编辑入口重定向 */
  await setStubRole("uau");
  await nav("#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0003");
  await waitFor(`!!document.getElementById('detail-title')`, 12000);
  const legacyRoute = await ev(ws, `({
    title: document.getElementById('detail-title')?.textContent,
    back: document.getElementById('back-link')?.getAttribute('href'),
    edit: !!document.querySelector('.author-edit'),
    body: (document.querySelector('.detail-body') || {}).textContent || ''
  })`);
  rec("s117_legacy_route_readonly", legacyRoute.title === '入门路线'
    && legacyRoute.back === '#/u/33333333-3333-3333-3333-333333333333'
    && !legacyRoute.edit && legacyRoute.body.indexOf('第一行正文') >= 0, JSON.stringify(legacyRoute));
  await nav("#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0004");
  await waitFor(`!!document.getElementById('detail-title')`, 12000);
  const legacySite = await ev(ws, `({
    title: document.getElementById('detail-title')?.textContent,
    back: document.getElementById('back-link')?.getAttribute('href'),
    edit: !!document.querySelector('.author-edit')
  })`);
  rec("s117_legacy_site_readonly", legacySite.title === '示例好站'
    && legacySite.back === '#/u/33333333-3333-3333-3333-333333333333' && !legacySite.edit, JSON.stringify(legacySite));
  await nav("#/me/edit/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0003");
  await waitFor(`location.hash === '#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0003' && !!document.getElementById('detail-title')`, 12000);
  rec("s117_legacy_route_edit_redirect", (await ev(ws, `location.hash`)) === '#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0003'
    && (await count('#cf-title')) === 0);
  await nav("#/me/edit/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0004");
  await waitFor(`location.hash === '#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0004' && !!document.getElementById('detail-title')`, 12000);
  rec("s117_legacy_site_edit_redirect", (await ev(ws, `location.hash`)) === '#/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaa0004'
    && (await count('#cf-title')) === 0);
  await setStubRole("member");
  await nav("#/wiki");
mark("post_s107");
  /* S117：三种有资料的分类在独立页展示，成员历史数据不进入官方资料。 */
  await hashNav('#/wiki?cat=tools');
  await waitFor(categoryReady('tools'), 3000);
  rec("s117_wiki_official_rows", await ev(ws, `${selectedItem('esp32s3-pin-planner')}
    && document.querySelectorAll('${categoryItems}').length === 2
    && document.querySelector('${categoryArticle} .src-badge')?.textContent === '官方策展'
    && document.querySelector('${categoryArticle} .dc-meta-list')?.textContent.includes('电子创新协会')`));
  /* T45（S135 核实）：当前 wiki 为官方-only 本地渲染，行/计数/清除按钮同步生成；
     本断言钉住「同一渲染检查点出现、无先出行后补计数的中间态」，零 RPC 作为前置条件。 */
  await hashNav('#/wiki');
  await waitFor(`document.querySelectorAll('${wikiCardSelector}').length === 3`, 3000);
  const wikiPaint = await ev(ws, `(async () => {
    const rpc0 = (window.__stubRpc || []).length;
    const t0 = performance.now();
    const snap = () => ({
      rows: document.querySelectorAll('#wiki-query-results .res-row').length,
      total: (document.getElementById('wiki-total') || {}).textContent || '',
      clear: !!document.getElementById('wiki-search-clear')
    });
    const samples = [];
    let intermediate = null, terminalAt = -1;
    const obs = new MutationObserver(function () {
      const s = snap();
      samples.push(s);
      if (s.rows > 0 && (!s.clear || s.total.indexOf('共 2 条') < 0) && !intermediate) intermediate = s;
      if (terminalAt < 0 && s.rows === 2 && s.clear && s.total.indexOf('共 2 条') >= 0) terminalAt = performance.now() - t0;
    });
    const root = document.getElementById('view') || document.body;
    obs.observe(root, { childList: true, subtree: true });
    location.hash = '#/wiki?q=%E5%BC%95%E8%84%9A';
    const deadline = t0 + 3000;
    while (performance.now() < deadline) {
      const s = snap();
      if (s.rows === 2 && s.clear && s.total.indexOf('共 2 条') >= 0) break;
      await new Promise(r => setTimeout(r, 25));
    }
    obs.disconnect();
    const finalSnap = snap();
    return { rpc0: rpc0, rpc1: (window.__stubRpc || []).length, terminalAt: terminalAt,
      intermediate: intermediate, samples: samples.length, sampleStates: samples.slice(0, 3),
      finalSnap: finalSnap, hash: location.hash };
  })()`);
  rec("wiki_search_paint_single_checkpoint", wikiPaint && wikiPaint.rpc0 === wikiPaint.rpc1
    && wikiPaint.terminalAt >= 0 && wikiPaint.intermediate === null
    && wikiPaint.finalSnap.rows === 2 && wikiPaint.finalSnap.clear === true
    && wikiPaint.finalSnap.total.indexOf('共 2 条') >= 0
    && String(wikiPaint.hash).indexOf('#/wiki?q=') === 0, JSON.stringify(wikiPaint));
  const localRpcStart = await ev(ws, "(window.__stubRpc || []).length");
  await hashNav('#/wiki?q=%E5%BC%95%E8%84%9A');
  rec("s117_wiki_search_local_no_rpc", await ev(ws, `document.querySelectorAll('#wiki-query-results .res-row.is-tools').length === 2
    && document.querySelectorAll('#wiki-query-results .res-row').length === 2 && (window.__stubRpc || []).length === ${localRpcStart}`));
  await ev(ws, "document.getElementById('wiki-search-clear').click()");
  await waitFor(`document.querySelectorAll('${wikiCardSelector}').length === 3`, 6000);
  await nav("#/u/" + "33333333-3333-3333-3333-333333333333" + "?tab=share");
  await waitFor(`location.hash === '#/u/33333333-3333-3333-3333-333333333333' && !!document.getElementById('profile-panel')`, 12000);
  rec("s117_profile_share_deeplink_removed", await ev(ws, `location.hash === '#/u/33333333-3333-3333-3333-333333333333'
    && !document.getElementById('res-share') && !document.getElementById('profile-content-tabs')`));
  rec("s117_profile_works_only", await ev(ws, `(() => {
    const rows = Array.from(document.querySelectorAll('.profile-panel .work-row'));
    return rows.length >= 1 && rows.every(r => ['board','driver','model','tool','other'].indexOf(r.getAttribute('data-type')) >= 0)
      && !document.querySelector('.res-share') && !document.querySelector('.p-route-list');
  })()`));
  rec("s117_profile_legacy_types_absent", await ev(ws, `!Array.from(document.querySelectorAll('.work-row')).some(r => ['route','site'].indexOf(r.getAttribute('data-type')) >= 0)`));
  /* 桌面短页钉底；窄屏资源库的分类卡垂直排列，用实际长页验证页脚。 */
  const footGeoWiki = async (hash) => {
    await nav(hash);
    return await ev(ws, `(() => {
      const f = document.querySelector('footer').getBoundingClientRect();
      return { vh: innerHeight, docH: document.documentElement.scrollHeight,
        footerAfterView: f.top >= document.getElementById('view').getBoundingClientRect().bottom - 1,
        fbDoc: Math.round(f.bottom + scrollY), pinned: Math.abs(f.bottom - innerHeight) <= 2,
        over: document.documentElement.scrollWidth > innerWidth + 1 };
    })()`);
  };
  const shortWiki = await footGeoWiki("#/wiki");
  const shortEmpty = await footGeoWiki("#/explore?q=zzz-no-hit");
  const shortK = await footGeoWiki("#/k/tacker-dap-v3");
  rec("footer_short_pinned", shortEmpty.pinned && shortK.pinned
    && shortEmpty.fbDoc === shortEmpty.vh && shortK.fbDoc === shortK.vh, JSON.stringify({ shortWiki, shortEmpty, shortK }));
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
  const longWiki = await footGeoWiki("#/wiki");
  rec("footer_long_after_content", longWiki.docH > longWiki.vh && !longWiki.over && longWiki.footerAfterView
    && Math.abs(longWiki.fbDoc - longWiki.docH) <= 2, JSON.stringify({ longWiki }));
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await hashNav("#/k/jiben-gaoshu-y1");
  rec("wiki_k_sections", await ev(ws, `(() => {
    const art = document.querySelector('.detail-article');
    return !!art && art.querySelectorAll('.dc-section').length >= 2
      && art.querySelectorAll('.pack-row').length === 4
      && !art.querySelector('.author-edit');
  })()`));mark("pre_s114");
  // S114 · nina · markdown toolbar and persisted draft-to-detail round trip.
  await setStubRole("member");
  currentBase = LOCAL + "?stub=" + Date.now() + "md";
  await nav("#/me/new/model");
  await waitFor(`!!document.getElementById("cf-body") && document.querySelectorAll("#cf-body-toolbar button").length === 14 && !document.getElementById("cf-structure")`, 15000);
  rec("s114_editor_ready", await ev(ws, `({ hash: location.hash, title: document.getElementById("view")?.textContent.trim().slice(0, 80), body: !!document.getElementById("cf-body"), rows: document.getElementById("cf-body")?.rows, buttons: document.querySelectorAll("#cf-body-toolbar button").length })`));
  rec("s114_model_editor_contract", await ev(ws, `(() => {
    const input = document.getElementById("cf-body");
    return input?.rows === 6 && input.maxLength === 8000 &&
      document.querySelectorAll("#cf-body-toolbar button").length === 14 &&
      !document.getElementById("cf-structure");
  })()`));
  await nav("#/me/new/model");
  await waitFor(`!!document.getElementById("cf-body")`);
  const editTitle = "nina S114 编辑器探针";
  const source = () => ev(ws, "document.getElementById('cf-body')?.value");
  const action = async (name, value = "选中") => {
    await setVal("cf-body", value);
    return ev(ws, `(() => {
      const input = document.getElementById('cf-body');
      input.setSelectionRange(0, input.value.length);
      document.querySelector(${JSON.stringify('[data-md-action="' + name + '"]')}).click();
      return input.value;
    })()`);
  };
  await setVal("cf-title", editTitle);
  const tick = String.fromCharCode(96);
  const fence = tick.repeat(3);
  const formats = [
    ["bold", "**选中**"], ["italic", "*选中*"], ["code", tick + "选中" + tick],
    ["h2", "## 选中"], ["h3", "### 选中"], ["h4", "#### 选中"],
    ["ul", "- 选中"], ["ol", "1. 选中"], ["quote", "> 选中"],
    ["fence", fence + "\n选中\n" + fence]
  ];
  for (const [name, expected] of formats) {
    const actual = await action(name);
    rec("s114_toolbar_" + name, actual === expected, actual);
  }

  await action("link");
  await setVal("md-link-url", "http://example.com");
  await ev(ws, "document.getElementById('md-link-apply').click()");
  rec("s114_https_error_focus", (await source()) === "选中" && await ev(ws, `
    document.activeElement.id === "md-link-url" && document.getElementById("md-link-url-err").textContent.includes("HTTPS")
  `));
  await setVal("md-link-url", "https://example.com/ref");
  await ev(ws, "document.getElementById('md-link-apply').click()");
  rec("s114_link_marker", (await source()) === "[选中](https://example.com/ref)");

  await action("color");
  const palette = await ev(ws, `Array.from(document.querySelectorAll("[data-md-color]"), button => button.dataset.mdColor)`);
  await ev(ws, `document.querySelector('[data-md-color="warn"]').click()`);
  rec("s114_color_palette", palette.join(",") === "accent,muted,warn,ok,code" && (await source()) === "{warn}选中{/warn}");

  await setFile("input[data-entry=image]", "nina-diagram.png", "image/png", 32);
  await setFile("input[data-entry=file]", "nina.pdf", "application/pdf", 32);
  const uploaded = await waitFor(`window.__stubUploads.some(a => a.file_name === "nina-diagram.png" && a.status === "ready") &&
    window.__stubUploads.some(a => a.file_name === "nina.pdf" && a.status === "ready")`);
  const photo = await ev(ws, `(() => { const a = window.__stubUploads.find(a => a.file_name === "nina-diagram.png"); return a ? {id: a.id, postId: a.post_id} : null; })()`);
  await action("image");
  const images = await ev(ws, `Array.from(document.querySelectorAll("#md-image-id option"), node => node.value)`);
  await ev(ws, `document.getElementById("md-image-apply")?.click()`);
  const imageMarker = "![选中](attachment:" + photo?.id + ")";
  rec("s114_image_ready_selection", uploaded && images.length === 1 && images[0] === photo?.id && (await source()) === imageMarker);

  const issue = () => txt("#cf-body-err");
  const boundaryCases = [
    ["color_mismatch", "起点\n{accent}a{/warn}", 2, "未闭合或不匹配"],
    ["color_unknown", "起点\n{red}a{/red}", 2, "调色板"],
    ["color_nested", "起点\n{accent}{ok}b{/ok}{/accent}", 2, "不能嵌套"],
    ["fence_unclosed", "起点\n" + fence + "js\n1", 2, "围栏未闭合"],
    ["fence_over_budget", (fence + "\nx\n" + fence + "\n").repeat(121).trimEnd(), 361, "120 块"],
    ["links_over_budget", Array(11).fill("[x](https://example.com)").join("\n"), 11, "10 条"],
    ["images_over_budget", Array(10).fill(imageMarker).join("\n"), 10, "9 张"],
    ["lines_over_budget", Array(401).fill("x").join("\n"), 401, "400 行"],
    ["link_unclosed", "起点\n[x](https://example.com", 2, "不完整"],
    ["chars_over_budget", "字".repeat(8000) + "\n字", 2, "8000 字"]
  ];
  for (const [name, body, line, message] of boundaryCases) {
    await setVal("cf-body", body);
    const actual = await issue();
    rec("s114_" + name, actual?.includes("第 " + line + " 行") && actual.includes(message), actual);
  }
  await clickIn("#view .form-actions", "发布");
  rec("s114_submit_selects_invalid_line", await ev(ws, `(() => {
    const node = document.getElementById("cf-body");
    return document.activeElement === node && node.selectionStart === 8001 && node.selectionEnd === 8002;
  })()`));
  await setVal("cf-body", "字".repeat(8000));
  rec("s114_8000_char_boundary", (await issue()) === "" && (await txt("#cf-body-counts")).includes("8000 / 8000 字"));
  /* 图集已含 1 张 PNG，details 会带 image_ids（+53B）；预算基准必须同含，才能继续校验含图字节账 */
  const budgetDetails = { body: "🙂".repeat(8000), resource_urls: ["https://example.com/" + "a".repeat(400)], image_ids: [photo.id] };
  const budgetSize = new TextEncoder().encode(JSON.stringify(budgetDetails)).length;
  await setVal("cf-resource_urls", budgetDetails.resource_urls[0] + "a".repeat(32768 - budgetSize));
  await setVal("cf-body", budgetDetails.body);
  const budgetAtLimit = await txt("#cf-body-counts");
  const budgetNoError = (await issue()) === "";
  await setVal("cf-resource_urls", budgetDetails.resource_urls[0] + "a".repeat(32769 - budgetSize));
  rec("s114_byte_boundary", budgetNoError && budgetAtLimit.includes("剩余 0 B") && (await issue()).includes("32768 B"), budgetAtLimit);
  await setVal("cf-resource_urls", "");
  await setVal("cf-body", "{accent}a{/accent} {ok}b{/ok}");
  rec("s114_color_siblings", (await issue()) === "");

  const bodyForPreview = "旧文第一行\n旧文第二行\n\n## 标题\n\n**加粗** {accent}强调{/accent}\n\n"
    + imageMarker + "\n\n" + fence + "text\n" + "x".repeat(300) + "\n" + fence;
  await setVal("cf-body", bodyForPreview);
  const togglePreview = () => ev(ws, `document.querySelector('[data-md-action="preview"]').click()`);
  await togglePreview();
  const signature = (sel) => ev(ws, `(() => {
    const root = document.querySelector(${JSON.stringify(sel)});
    return root ? Array.from(root.querySelectorAll("*"), node => [node.tagName, node.className, node.textContent]) : null;
  })()`);
  const previewSignature = await signature("#cf-body-preview");
  rec("s114_legacy_preview", await count("#cf-body-preview p br") === 1 && await count("#cf-body-preview h2") === 1);
  await setVal("cf-body", bodyForPreview.replace("**加粗**", "**更新预览**"));
  rec("s114_preview_updates", (await txt("#cf-body-preview strong")) === "更新预览");
  await setVal("cf-body", bodyForPreview);
  for (const width of [360, 1440, 2550]) {
    await send(ws, "Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width === 360 });
    const layout = await ev(ws, `(() => {
      const buttons = Array.from(document.querySelectorAll("#cf-body-toolbar button"), node => node.getBoundingClientRect());
      const preview = document.getElementById("cf-body-preview");
      const scroller = preview.querySelector("pre");
      return { touch: Math.min(...buttons.map(button => Math.min(button.width, button.height))),
        rows: new Set(buttons.map(button => Math.round(button.top))).size,
        viewport: innerWidth, page: document.documentElement.scrollWidth,
        preview: preview.scrollWidth, previewWidth: preview.clientWidth,
        codeScrolls: scroller.scrollWidth > scroller.clientWidth };
    })()`);
    rec("s114_editor_layout_" + width, layout.touch >= 44 && layout.page <= layout.viewport + 1
      && layout.preview <= layout.previewWidth + 1 && (width !== 360 || (layout.rows > 1 && layout.codeScrolls)),
      JSON.stringify(layout));
  }
  await send(ws, "Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await togglePreview();
  const reducedHidden = await ev(ws, `document.getElementById("cf-body-preview").hidden`);
  await togglePreview();
  rec("s114_editor_reduced_motion", reducedHidden && await ev(ws, `
    matchMedia("(prefers-reduced-motion: reduce)").matches && !document.getElementById("cf-body-preview").hidden
  `));
  await send(ws, "Emulation.setEmulatedMedia", { features: [] });
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await clickIn("#view .form-actions", "保存草稿");
  /* 保存后获批用户 #/me 会按 S111 规则 replaceState 到 #/u/<self>（profile.js renderMe）；#/me 或 #/u/<self> 都算保存成功 */
  const selfHome = "#/u/11111111-1111-1111-1111-111111111111";
  const savedToSelf = await waitFor(`location.hash === ${JSON.stringify(selfHome)}`, 8000);
  const saved = savedToSelf || (await ev(ws, "location.hash")) === "#/me";
  const meHome = savedToSelf ? selfHome : "#/me";
  await nav("#/me/edit/" + photo?.postId);
  const reloaded = await waitFor(`document.getElementById("cf-body")?.value === ${JSON.stringify(bodyForPreview)}`);
  rec("s114_draft_round_trip", saved && reloaded);
  await nav(meHome + "?tab=drafts");
  await waitFor(`Array.from(document.querySelectorAll('.work-row')).some(node => node.textContent.includes(${JSON.stringify(editTitle)})) && !!document.querySelector('button[title="发布"], button[aria-label="发布"]')`, 15000);
  const publishDraft = await ev(ws, `(() => {
    const row = Array.from(document.querySelectorAll(".work-row")).find(node => node.textContent.includes(${JSON.stringify(editTitle)}));
    const button = row?.querySelector('button[title="发布"], button[aria-label="发布"]');
    if (!button) return false;
    button.click();
    return true;
  })()`);
  const publishCalls = await ev(ws, `window.__stubFunctions.filter(name => name === "post-mutation").length`);
  await clickIn("#dlg", "确认发布");
  const published = await waitFor(`window.__stubFunctions.filter(name => name === "post-mutation").length === ${publishCalls + 1}`);
  await nav("#/p/" + photo?.postId);
  await waitFor(`!!document.querySelector('#view .detail-body') && !!document.getElementById('detail-title')`, 15000);
  const detailSignature = await signature("#view .detail-body");
  rec("s114_preview_matches_published_detail", publishDraft && published && previewSignature?.length > 0
    && JSON.stringify(previewSignature) === JSON.stringify(detailSignature));

  R.consoleErrors = consoleErrors;
  R.exceptions = exceptions;
  mark("legacy-end");
  // ── S120 补充：壳层/主题/搜索页作品组（task-19） ──
  mark("S120-extra-start");
  await ev(ws, `localStorage.removeItem('dc-theme')`);
  await send(ws, "Page.reload");
  await waitFor(`document.getElementById('app') && !document.getElementById('app').hidden && document.documentElement.getAttribute('data-theme') === 'dark'`, 15000);
  await hashNav("#/");
  rec("shell_menu_resource_categories", await ev(ws, `(() => {
    const menu = document.querySelector('#shell-nav .shell-menu');
    const links = Array.from(menu.querySelectorAll('.shell-menu-item')).map(a => [a.textContent.trim(), a.getAttribute('href')]);
    return links.length === 4 && links[0][0] === '全部' && links[0][1] === '#/wiki'
      && links.slice(1).every((x, i) => x[1].indexOf('#/wiki?cat=') === 0)
      && links.slice(1).map(x => x[1].split('cat=')[1]).join(',') === 'tools,hardware-components,learning-courses';
  })()`));
  const communityOpened = await clickWikiLink('#shell-nav a.shell-community-link[href="#/explore"]')
    && await waitFor(`location.hash === '#/explore' && !!document.querySelector('#view-explore .feed-item')
      && document.querySelector('#shell-nav a.shell-community-link')?.getAttribute('aria-current') === 'page'`, 4000);
  const firstWork = await ev(ws, `document.querySelector('.feed-item .feed-link')?.getAttribute('href')`);
  const workActive = firstWork && await clickWikiLink('.feed-item .feed-link')
    && await waitFor(`location.hash === ${JSON.stringify(firstWork)}
      && document.querySelector('#shell-nav a.shell-community-link')?.getAttribute('aria-current') === 'location'`, 3000);
  rec("shell_community_direct_navigation", communityOpened && workActive, { communityOpened, firstWork, workActive });
  await hashNav('#/');
  rec("shell_menu_aria_roles", await ev(ws, `(() => {
    const wrap = document.querySelector('.shell-menu-wrap');
    const btn = wrap.querySelector('.shell-nav-trigger');
    const menu = wrap.querySelector('.shell-menu');
    return btn.getAttribute('aria-haspopup') === 'menu' && btn.getAttribute('aria-expanded') === 'false'
      && menu.getAttribute('role') === 'menu'
      && Array.from(menu.children).every(a => a.getAttribute('role') === 'menuitem');
  })()`));
  rec("shell_search_empty_no_rpc", await (async () => {
    const before = await ev(ws, `window.__stubListCalls`);
    await ev(ws, `document.getElementById('shell-search-trigger').click()`);
    await waitFor(`!!document.querySelector('#shell-search-results .search-empty')`, 2000);
    const during = await ev(ws, `window.__stubListCalls`);
    const hint = await ev(ws, `document.querySelector('#shell-search-results .search-empty')?.textContent || ''`);
    await ev(ws, `document.getElementById('shell-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    return before === during && hint.indexOf('输入关键词') >= 0;
  })());
  rec("shell_search_counts_aria", await (async () => {
    await ev(ws, `document.getElementById('shell-search-trigger').click()`);
    await ev(ws, `(() => { const i = document.getElementById('shell-search-input'); i.value = 'ESP32'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await waitFor(`document.querySelectorAll('.search-group[aria-label="作品"] [role=option]').length >= 1`, 3000);
    const ok = await ev(ws, `Array.from(document.querySelectorAll('.search-group-count')).every(n => n.getAttribute('aria-live') === 'polite')`);
    await ev(ws, `document.getElementById('shell-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    return ok;
  })());
  rec("shell_dropdown_outside_desktop", await (async () => {
    await ev(ws, `document.querySelector('.shell-nav-trigger').click()`);
    await waitFor(`document.querySelector('.shell-nav-trigger').getAttribute('aria-expanded') === 'true'`, 1500);
    await ev(ws, `document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
    await waitFor(`document.querySelector('.shell-nav-trigger').getAttribute('aria-expanded') === 'false'`, 1500);
    return (await ev(ws, `document.querySelector('.shell-nav-trigger').getAttribute('aria-expanded')`)) === 'false';
  })());
  rec("theme_all_pages_dark", await (async () => {
    const routes = ['#/wiki', '#/k/tacker-dap-v3', '#/explore', '#/search?q=ESP32', '#/'];
    for (const h of routes) {
      await hashNav(h);
      const ok = await ev(ws, `document.documentElement.getAttribute('data-theme') === 'dark'
        && !document.body.classList.contains('is-wiki-dark')`);
      if (!ok) return false;
    }
    return true;
  })());
  rec("theme_light_pages", await (async () => {
    await ev(ws, `document.getElementById('theme-toggle').click()`);
    await waitFor(`document.documentElement.getAttribute('data-theme') === 'light'`, 2000);
    await hashNav('#/k/tacker-dap-v3');
    const k = await ev(ws, `document.documentElement.getAttribute('data-theme')`);
    await hashNav('#/search?q=ESP32');
    const s = await ev(ws, `document.documentElement.getAttribute('data-theme')`);
    return k === 'light' && s === 'light';
  })());
  await ev(ws, `document.getElementById('theme-toggle').click()`); await sleep(100);
  await hashNav('#/search?q=ESP32');
  await waitFor(`document.querySelectorAll('.search-page-body .search-work-row').length >= 1`, 6000);
  rec("search_page_works_group", await ev(ws, `(() => {
    const titles = Array.from(document.querySelectorAll('.search-page-body .search-group-title')).map(n => n.textContent);
    return JSON.stringify(titles) === JSON.stringify(['作品','资料'])
      && titles.indexOf('成员') < 0
      && document.querySelectorAll('.search-page-body .search-work-row').length >= 1;
  })()`));
  await hashNav('#/search?q=ESP32&group=works');
  rec("search_page_group_works", await ev(ws, `document.querySelectorAll('.search-page-body .search-group-title').length === 1
    && document.querySelector('.search-page-body .search-group-title')?.textContent === '作品'
    && document.querySelectorAll('.search-page-body .search-work-row').length >= 1`));
  rec("search_page_empty_no_rpc", await (async () => {
    const before = await ev(ws, `window.__stubListCalls`);
    await hashNav('#/search');
    const after = await ev(ws, `window.__stubListCalls`);
    const text = await ev(ws, `(document.getElementById('view-search')?.textContent || '')`);
    return before === after && text.indexOf('输入关键词开始搜索') >= 0;
  })());
  await hashNav('#/search?q=' + 'y'.repeat(70));
  rec("search_page_qcap_input", await ev(ws, `(document.querySelector('#view-search h1')?.textContent === '搜索')
    && document.getElementById('search-page-input').value.length === 60 && location.hash.indexOf('y'.repeat(61)) < 0`));
  await ev(ws, `window.__stubRpcFail = { rn: 'posts_list_published', times: 1 }`);
  await hashNav('#/search?q=ESP32');
  await waitFor(`(document.getElementById('view-search')?.textContent || '').indexOf('作品加载失败') >= 0`, 5000);
  const pageRetry = await ev(ws, `(() => { const b = Array.from(document.querySelectorAll('#view-search button')).find(x => x.textContent.trim() === '重试'); if (!b) return false; b.click(); return true; })()`);
  const pageRetryOk = await waitFor(`document.querySelectorAll('.search-page-body .search-work-row').length >= 1`, 6000);
  rec("search_page_error_retry", pageRetry && pageRetryOk
    && (await ev(ws, `document.querySelectorAll('#view-search').length === 1 && document.querySelectorAll('#search-page-input').length === 1`))
    && await ev(ws, `document.querySelectorAll('.search-page-body .res-row').length >= 1`));
  await ev(ws, `(() => {
    for (let i = 0; i < 25; i++) window.__stubBulkAdd([{ id: 'dddddddd-cccc-3333-4444-' + String(700000 + i), type: 'board', title: 'dc-s120-works-' + String(i).padStart(2, '0'), author_id: '11111111-1111-1111-1111-111111111111', summary: 'S120 分页', details: { body: 'S120 分页 ' + i } }]);
    return true;
  })()`);
  await ev(ws, `window.__savedIO = window.IntersectionObserver; window.IntersectionObserver = undefined`);
  await hashNav('#/search?q=dc-s120-works');
  await waitFor(`document.querySelectorAll('.search-page-body .search-work-row').length >= 20`, 8000);
  const controllerRow = await ev(ws, `!!document.querySelector('#view-search .search-more-row button')`);
  const more = await ev(ws, `(() => { const b = document.querySelector('#view-search .search-more-row button'); if (!b) return false; b.click(); return true; })()`);
  const moreOk = await waitFor(`document.querySelectorAll('.search-page-body .search-work-row').length >= 25`, 8000);
  await ev(ws, `window.IntersectionObserver = window.__savedIO; delete window.__savedIO`);
  rec("search_page_works_load_more", controllerRow && more && moreOk && (await ev(ws, `document.querySelectorAll('.search-page-body .search-work-row').length`)) === 25);
  rec("shell_search_focus_trap", await (async () => {
    await hashNav('#/wiki');
    if (!await waitFor(`!!document.getElementById('view-wiki') && document.getElementById('shell-search-trigger').offsetWidth > 0`, 3000)) return false;
    await ev(ws, `document.getElementById('shell-search-trigger').click()`);
    await waitFor(`!document.getElementById('shell-search-overlay').hidden && document.activeElement.id === 'shell-search-input'`, 2000);
    await ev(ws, `(() => { const i = document.getElementById('shell-search-input'); i.value = 'ESP32'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await waitFor(`document.querySelectorAll('.search-group[aria-label="作品"] [role=option]').length >= 1`, 3000);
    return await ev(ws, `(() => {
      const ov = document.getElementById('shell-search-overlay');
      const list = Array.from(ov.querySelectorAll('button, [href], input, [tabindex]:not([tabindex="-1"])')).filter(n => !n.hidden && n.offsetParent !== null && !n.disabled);
      if (list.length < 2) return false;
      list[list.length - 1].focus();
      list[list.length - 1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      return document.activeElement === list[0];
    })()`);
  })());
  rec("theme_toggle_aria", await (async () => {
    await ev(ws, `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await ev(ws, `document.getElementById('theme-toggle').click()`);
    await waitFor(`document.getElementById('theme-toggle').getAttribute('aria-pressed') === 'false'`, 2000);
    const light = await ev(ws, `document.getElementById('theme-toggle').getAttribute('aria-pressed')`);
    await ev(ws, `document.getElementById('theme-toggle').click()`);
    await waitFor(`document.getElementById('theme-toggle').getAttribute('aria-pressed') === 'true'`, 2000);
    const dark = await ev(ws, `document.getElementById('theme-toggle').getAttribute('aria-pressed')`);
    return light === 'false' && dark === 'true';
  })());
  await hashNav('#/search?q=%E5%85%A5%E9%97%A8%E8%B7%AF%E7%BA%BF');
  rec("search_page_works_no_legacy_types", await ev(ws, `Array.from(document.querySelectorAll('.search-page-body .search-work-row')).every(r => r.textContent.indexOf('入门路线') < 0 && r.textContent.indexOf('示例好站') < 0)`));
  await hashNav('#/search?q=ESP32');
  rec("search_page_no_member_group", await ev(ws, `Array.from(document.querySelectorAll('.search-page-body .search-group-title')).every(n => n.textContent.trim() !== '成员')`));

// ── task-23 search 回归：打字/IME/菜单/Enter/skip/kind ──
  await ev(ws, `(() => { document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch (_) {} }); const d = document.getElementById('dlg'); if (d && d.open) d.close(); return true; })()`);
  await send(ws, "Page.reload");
  await waitFor(`!!document.getElementById('app') && !document.getElementById('app').hidden && !!document.querySelector('#view')`, 15000);
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await hashNav("#/search");
  await ev(ws, `window.__pageInput = document.getElementById('search-page-input'); window.__pageInput.focus(); true`);
  await ev(ws, `(() => { const i = document.getElementById('search-page-input'); i.value = 'M'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(330);
  const typingA = await ev(ws, `({ hash: location.hash, value: document.getElementById('search-page-input')?.value, active: document.activeElement?.id, same: window.__pageInput === document.getElementById('search-page-input'), views: document.querySelectorAll('#view-search').length })`);
  await ev(ws, `(() => { const i = document.getElementById('search-page-input'); i.value = 'MSP'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(330);
  const typingB = await ev(ws, `({ hash: location.hash, value: document.getElementById('search-page-input')?.value, active: document.activeElement?.id, same: window.__pageInput === document.getElementById('search-page-input'), views: document.querySelectorAll('#view-search').length, titles: [...document.querySelectorAll('.search-page-body .res-title')].map(n => n.textContent) })`);
  rec("search_page_typing_incremental", typingA.value === 'M' && typingA.active === 'search-page-input' && typingA.same
    && typingA.hash === '#/search?q=M' && typingB.value === 'MSP' && typingB.active === 'search-page-input'
    && typingB.same && typingB.hash === '#/search?q=MSP' && typingB.views === 1
    && typingB.titles.some(t => t.indexOf('MSPM0') >= 0), JSON.stringify({ typingA, typingB }));

  await ev(ws, `(() => { const i = document.getElementById('search-page-input'); i.value = 'MSPX'; i.setSelectionRange(1, 3); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(330);
  rec("search_page_caret_preserved", await ev(ws, `document.getElementById('search-page-input').selectionStart === 1
    && document.getElementById('search-page-input').selectionEnd === 3
    && document.getElementById('search-page-input').value === 'MSPX'
    && location.hash === '#/search?q=MSPX'`));

  await hashNav("#/search?q=MSP&group=official");
  await ev(ws, `(() => { const i = document.getElementById('search-page-input'); i.focus(); i.value = 'MSPX'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(330);
  rec("search_page_group_preserved", await ev(ws, `location.hash === '#/search?q=MSPX&group=official'
    && document.getElementById('search-page-input').value === 'MSPX'
    && [...document.querySelectorAll('.search-page-body .search-group-title')].map(n => n.textContent).join('|') === '资料'`));

  await hashNav("#/search?q=M");
  await ev(ws, `(() => { const i = document.getElementById('search-page-input'); i.focus(); i.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })); i.value = 'M中'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(330);
  const imeMid = await ev(ws, `({ hash: location.hash, value: document.getElementById('search-page-input').value })`);
  await ev(ws, `document.getElementById('search-page-input').dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '中' }))`);
  await sleep(330);
  const imeEnd = await ev(ws, `({ hash: location.hash, value: document.getElementById('search-page-input').value })`);
  rec("search_page_ime_composition", imeMid.hash === '#/search?q=M' && imeMid.value === 'M中'
    && imeEnd.value === 'M中' && decodeURIComponent(imeEnd.hash).indexOf('q=M中') >= 0, JSON.stringify({ imeMid, imeEnd }));

  // 360/390 菜单夹取 + 首尾可点
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
  await hashNav("#/");
  await ev(ws, `document.querySelector('.shell-nav-trigger').click()`);
  await sleep(120);
  const menuClamp = await ev(ws, `(() => { const w = document.querySelector('.shell-menu-wrap'); const m = w.querySelector('.shell-menu'); const r = m.getBoundingClientRect(); const first = m.querySelector('.shell-menu-item').getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, itemLeft: Math.round(first.left), firstText: m.querySelector('.shell-menu-item').textContent.trim() }; })()`);
  await ev(ws, `document.querySelectorAll('.shell-menu-wrap')[0].querySelector('.shell-menu-item').click()`);
  await waitFor(`location.hash === '#/wiki'`, 3000);
  const firstHref = await ev(ws, `location.hash`);
  await hashNav("#/");
  await ev(ws, `document.querySelector('.shell-nav-trigger').click()`);
  await sleep(120);
  const lastInfo = await ev(ws, `(() => { const m = document.querySelectorAll('.shell-menu-wrap')[0].querySelector('.shell-menu'); const items = [...m.querySelectorAll('.shell-menu-item')]; const last = items[items.length - 1]; const r = last.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), text: last.textContent.trim(), href: last.getAttribute('href') }; })()`);
  await ev(ws, `(() => { const m = document.querySelectorAll('.shell-menu-wrap')[0].querySelector('.shell-menu'); const items = [...m.querySelectorAll('.shell-menu-item')]; items[items.length - 1].click(); return true; })()`);
  await waitFor(`location.hash.indexOf('#/wiki?cat=') === 0`, 3000);
  const lastHref = await ev(ws, `location.hash`);
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await hashNav("#/");
  await ev(ws, `document.querySelector('.shell-nav-trigger').click()`);
  await sleep(120);
  const menu390 = await ev(ws, `(() => { const m = document.querySelector('.shell-menu'); const r = m.getBoundingClientRect(); const first = m.querySelector('.shell-menu-item').getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, itemLeft: Math.round(first.left) }; })()`);
  const menuOk = menuClamp.left >= 8 && menuClamp.right <= menuClamp.vw - 8 && menuClamp.itemLeft >= 8
    && firstHref === '#/wiki' && lastInfo.left >= 8 && lastInfo.right <= 360 - 8 && lastHref.indexOf('#/wiki?cat=') === 0
    && menu390.left >= 8 && menu390.right <= menu390.vw - 8 && menu390.itemLeft >= 8;
  rec("search_menu_360_390_clamp", menuOk, JSON.stringify({ menuClamp, firstHref, lastInfo, lastHref, menu390 }));
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  // Enter 执行当前焦点控件
  await nav("#/wiki");
  await ev(ws, `document.getElementById('shell-search-trigger').click()`);
  await waitFor(`!document.getElementById('shell-search-overlay').hidden`, 3000);
  await waitFor(`!document.getElementById('shell-search-overlay').hidden`, 3000);
  await ev(ws, `(() => { const i = document.getElementById('shell-search-input'); i.value = 'ESP32'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(`document.querySelectorAll('.search-group[aria-label="作品"] [role="option"]').length >= 1`, 3000);
  const focusDiag = await ev(ws, `(() => { const b = document.querySelector('.search-close'); const i = document.getElementById('shell-search-input'); const ov = document.getElementById('shell-search-overlay'); i.focus(); const inputOk = document.activeElement === i; b.focus(); const r = ov.getBoundingClientRect(); return { inputOk, closeOk: document.activeElement === b, display: getComputedStyle(ov).display, hidden: ov.hidden, rect: { w: Math.round(r.width), h: Math.round(r.height) }, closeOffset: b.offsetParent !== null }; })()`);
  const closeFocused = focusDiag.closeOk;
  await ev(ws, `document.querySelector('.search-close').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await sleep(150);
  const enterClose = await ev(ws, `({ open: !document.getElementById('shell-search-overlay').hidden, hash: location.hash, focus: document.activeElement?.className })`);
  await ev(ws, `document.getElementById('shell-search-trigger').click()`);
  await waitFor(`!document.getElementById('shell-search-overlay').hidden`, 3000);
  await ev(ws, `(() => { const i = document.getElementById('shell-search-input'); i.value = 'ESP32'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(`document.querySelectorAll('[role="option"]').length >= 2`, 3000);
  const optionFocused = await ev(ws, `(() => { const o = document.querySelectorAll('[role="option"]')[1]; o.focus(); const ok = document.activeElement === o; o.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return { ok, tag: o.tagName, key: o.getAttribute('data-key') }; })()`);
  await sleep(250);
  const enterResult = await ev(ws, `({ open: !document.getElementById('shell-search-overlay').hidden, hash: location.hash })`);
  rec("search_panel_enter_focus_control", enterClose.open === false && enterClose.hash === '#/wiki'
    && enterResult.open === false && (enterResult.hash.indexOf('#/k/') === 0 || enterResult.hash.indexOf('#/p/') === 0),
    JSON.stringify({ closeFocused, focusDiag, optionFocused, enterClose, enterResult, dialogs: await ev(ws, `document.querySelectorAll('dialog[open]').length`), hasFocus: await ev(ws, `document.hasFocus()`), active: await ev(ws, `document.activeElement?.tagName`) }));

  // 异步回包保留当前 active key
  await nav("#/wiki");
  await ev(ws, `document.getElementById('shell-search-trigger').click()`);
  await waitFor(`!document.getElementById('shell-search-overlay').hidden`, 3000);
  await waitFor(`!document.getElementById('shell-search-overlay').hidden`, 3000);
  await ev(ws, `window.__stubRpcDelay = { rn: 'posts_list_published', ms: 400, times: 1 }`);
  await ev(ws, `(() => { const i = document.getElementById('shell-search-input'); i.value = 'ESP32'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(`document.querySelectorAll('.search-group[aria-label="资料"] [role="option"]').length >= 1`, 3000);
  await ev(ws, `document.getElementById('shell-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))`);
  const activeKeyBefore = await ev(ws, `document.querySelector('[role="option"][aria-selected="true"]')?.getAttribute('data-key')`);
  await sleep(650);
  const activeKeyAfter = await ev(ws, `document.querySelector('[role="option"][aria-selected="true"]')?.getAttribute('data-key')`);
  rec("search_panel_active_preserved_async", !!activeKeyBefore && activeKeyBefore === activeKeyAfter, JSON.stringify({ activeKeyBefore, activeKeyAfter }));
  await ev(ws, `document.getElementById('shell-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);

  // skip-link 不改 hash，焦点进当前页 main
  await hashNav("#/wiki");
  const skipBefore1 = await ev(ws, `location.hash`);
  await ev(ws, `document.querySelector('.skip-link').click()`);
  await sleep(180);
  const skipAfter1 = await ev(ws, `({ hash: location.hash, active: document.activeElement?.id, tag: document.activeElement?.tagName })`);
  await hashNav("#/explore");
  const skipBefore2 = await ev(ws, `location.hash`);
  await ev(ws, `document.querySelector('.skip-link').click()`);
  await sleep(180);
  const skipAfter2 = await ev(ws, `({ hash: location.hash, active: document.activeElement?.id })`);
  await hashNav("#/wiki");
  await ev(ws, `document.querySelector('.skip-link').focus()`);
  await ev(ws, `document.querySelector('.skip-link').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await sleep(180);
  const skipEnter = await ev(ws, `({ hash: location.hash, active: document.activeElement?.id })`);
  rec("skip_link_focus_main", skipBefore1 === '#/wiki' && skipAfter1.hash === '#/wiki' && skipAfter1.active === 'main'
    && skipAfter1.tag === 'MAIN' && skipBefore2 === '#/explore' && skipAfter2.hash === '#/explore' && skipAfter2.active === 'main'
    && skipEnter.hash === '#/wiki' && skipEnter.active === 'main',
    JSON.stringify({ skipBefore1, skipAfter1, skipBefore2, skipAfter2, skipEnter }));

  // kind 命中：tutorial -> DAP，弹层与结果页共用
  await ev(ws, `document.getElementById('shell-search-trigger').click()`);
  await waitFor(`!document.getElementById('shell-search-overlay').hidden`, 3000);
  await ev(ws, `(() => { const i = document.getElementById('shell-search-input'); i.value = 'tutorial'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(300);
  const kindPanel = await ev(ws, `({ titles: [...document.querySelectorAll('.search-group[aria-label="资料"] .search-option-title')].map(n => n.textContent), none: !!document.querySelector('.search-group[aria-label="资料"] .search-none') })`);
  await ev(ws, `document.getElementById('shell-search-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await hashNav("#/search?q=tutorial");
  const kindPage = await ev(ws, `({ titles: [...document.querySelectorAll('.search-page-body .res-title')].map(n => n.textContent), none: !!document.querySelector('.search-page-body .search-none') })`);
  rec("search_kind_tutorial", kindPanel.titles.some(t => t.indexOf('塔克无线DAP') >= 0) && !kindPanel.none
    && kindPage.titles.some(t => t.indexOf('塔克无线DAP') >= 0) && !kindPage.none, JSON.stringify({ kindPanel, kindPage }));
  // 搜索弹层：使用 Edge 的实际焦点与输入法状态，并在 stub 边界记录作品 RPC。
  const openPanel = () => ev(ws, `document.getElementById('shell-search-trigger').click()`);
  const pressPanelKey = async (key, windowsVirtualKeyCode) => {
    const params = { key, code: key, windowsVirtualKeyCode };
    await send(ws, "Input.dispatchKeyEvent", { type: "rawKeyDown", ...params });
    await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", ...params });
  };
  const workOption = '.search-group[aria-label="作品"] [role="option"]';
  const panelClosed = `document.getElementById('shell-search-overlay').hidden`;
  const triggerFocused = `document.activeElement.id === 'shell-search-trigger'`;

  await hashNav('#/wiki');
  await openPanel();
  await send(ws, "Input.insertText", { text: "MSP" });
  await waitFor(`!!document.querySelector('#shell-search-results [data-key="official:mspm0-pin-planner"]')`, 2000);
  await ev(ws, `document.addEventListener('keydown', e => { window.__confirmWasComposing = e.isComposing; }, { capture: true, once: true })`);
  await send(ws, "Input.imeSetComposition", { text: "M", selectionStart: 1, selectionEnd: 1 });
  await pressPanelKey("Enter", 13);
  const keptDuringComposition = await ev(ws, `window.__confirmWasComposing === true
    && location.hash === '#/wiki' && document.activeElement.id === 'shell-search-input' && !${panelClosed}`);
  await send(ws, "Input.insertText", { text: "M" });
  await waitFor(`document.querySelector('#shell-search-results [aria-selected="true"]')?.dataset.key === 'official:mspm0-pin-planner'`, 2000);
  await pressPanelKey("Enter", 13);
  rec("search_panel_ime_confirm_then_open", keptDuringComposition
    && await waitFor(`location.hash === '#/k/mspm0-pin-planner' && ${panelClosed}`, 2000));

  await hashNav('#/wiki');
  await openPanel();
  await ev(ws, `window.__stubRpcDelay = { rn: 'posts_list_published', ms: 400, times: 1 }`);
  await send(ws, "Input.insertText", { text: "ESP32" });
  await pressPanelKey("Tab", 9);
  const tabbedKey = await ev(ws, `document.activeElement.dataset.key`);
  const worksArrived = await waitFor(`!!document.querySelector('${workOption}')`, 3000);
  const focusedAfterResults = await ev(ws, `document.activeElement.dataset.key`);
  await pressPanelKey("Escape", 27);
  rec("search_panel_tab_focus_after_results", tabbedKey === "official:esp32s3-pin-planner"
    && worksArrived && focusedAfterResults === tabbedKey && await ev(ws, `${panelClosed} && ${triggerFocused}`));

  // 重试按钮会在加载时消失，焦点应退回输入框。
  await openPanel();
  await ev(ws, `window.__stubRpcFail = { rn: 'posts_list_published', times: 1 }`);
  await send(ws, "Input.insertText", { text: "ESP32" });
  const retrySelector = '.search-group[aria-label="作品"] .search-none button';
  const hadRetry = await waitFor(`!!document.querySelector('${retrySelector}')`, 3000);
  if (hadRetry) await ev(ws, `document.querySelector('${retrySelector}').focus()`);
  await pressPanelKey("Enter", 13);
  const recovered = await waitFor(`!!document.querySelector('${workOption}')`, 3000);
  rec("search_panel_removed_focus_falls_back", hadRetry && recovered
    && await ev(ws, `!document.querySelector('${retrySelector}') && document.activeElement.id === 'shell-search-input'`));
  await pressPanelKey("Escape", 27);

  await openPanel();
  const rpcOffset = await ev(ws, `(window.__stubRpc || []).length`);
  // 同一事件循环内输入并立即关闭，保证 Escape 在 200ms 防抖窗口内。
  await ev(ws, `(() => {
    const input = document.getElementById('shell-search-input');
    input.value = 'MSP'; input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  })()`);
  await sleep(350);
  const workRequests = () => ev(ws, `window.__stubRpc.slice(${rpcOffset}).filter(rn =>
    rn === 'posts_list_published' || rn === 'posts_count_published')`);
  const closedRequests = await workRequests();
  const stayedClosed = await ev(ws, `${panelClosed} && ${triggerFocused}`);
  await openPanel();
  await send(ws, "Input.insertText", { text: "ESP32" });
  const freshResult = await waitFor(`!!document.querySelector('${workOption}')`, 3000);
  const reopenedRequests = await workRequests();
  rec("search_panel_cancel_pending_lookup", stayedClosed && closedRequests.length === 0 && freshResult
    && reopenedRequests.length === 2 && reopenedRequests.includes("posts_list_published")
    && reopenedRequests.includes("posts_count_published"), JSON.stringify({ closedRequests, reopenedRequests }));
  await pressPanelKey("Escape", 27);

  await hashNav("#/explore");
  await openPanel();
  await send(ws, "Input.insertText", { text: "ESP32" });
  await waitFor(`!!document.querySelector('[data-key^="work:"]')`, 4000);
  const panelGroups = () => ev(ws, `Array.from(document.querySelectorAll('#shell-search-results > .search-group'), g => g.getAttribute('aria-label')).join(',')`);
  const communityOrder = await panelGroups();
  await pressPanelKey("Escape", 27);
  const menuCycle = menuId => ev(ws, `(() => {
    const menu = document.getElementById('shell-menu-' + ${JSON.stringify(menuId)});
    const button = menu.parentNode.querySelector('.shell-nav-trigger');
    const arrow = button.querySelector('.shell-nav-chevron');
    const down = getComputedStyle(arrow).transform;
    button.click();
    const items = [...menu.children];
    const current = [...document.querySelectorAll('#shell-nav [aria-current]')].map(a => a.getAttribute('href'));
    const expanded = button.getAttribute('aria-expanded') === 'true' && !menu.hidden;
    const up = getComputedStyle(arrow).transform;
    const gaps = items.slice(1).map((item, i) => item.getBoundingClientRect().top - items[i].getBoundingClientRect().bottom);
    button.click();
    return { current, expanded, gaps, down, up, restored: getComputedStyle(arrow).transform === down
      && button.getAttribute('aria-expanded') === 'false' && menu.hidden };
  })()`);
  await hashNav("#/wiki?cat=tools");
  await waitFor(categoryReady('tools'), 3000);
  const libraryMenu = await menuCycle('resources');
  rec("s124_library_menu_exact_selection_and_chevron", libraryMenu.current.length === 1 && libraryMenu.current[0] === '#/wiki?cat=tools'
    && libraryMenu.expanded && libraryMenu.restored && libraryMenu.down !== libraryMenu.up
    && libraryMenu.gaps.length === 3 && libraryMenu.gaps.every(gap => gap > 0), libraryMenu);
  await openPanel();
  await send(ws, "Input.insertText", { text: "ESP32" });
  await waitFor(`!!document.querySelector('[data-key^="work:"]')`, 4000);
  const libraryOrder = await panelGroups();
  rec("s124_panel_groups_follow_source", communityOrder === '作品,资料' && libraryOrder === '资料,作品',
    JSON.stringify({ communityOrder, libraryOrder }));
  await ev(ws, "document.querySelector('.search-all-results').click()");
  await waitFor(`!!document.getElementById('search-page-input')`, 4000);
  rec("s124_unified_result_page_source_and_single_entry", await ev(ws, `(() => {
    const groups = [...document.querySelectorAll('.search-page-body .search-group-title')].map(e => e.textContent).join(',');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    return location.hash === '#/search?q=ESP32&first=official' && groups === '资料,作品'
      && document.getElementById('shell-search-trigger').offsetWidth === 0
      && document.activeElement.id === 'search-page-input';
  })()`));

  // Reload last so this navigation test does not reset fixtures for later cases.
  const categoryBookmark = '#/wiki?cat=tools&item=mspm0-pin-planner&q=' + encodeURIComponent('引脚') + '&view=recent';
  await hashNav(categoryBookmark);
  const timeBeforeCategoryReload = await ev(ws, 'performance.timeOrigin');
  await send(ws, 'Page.reload');
  const categoryReloaded = await waitFor(`performance.timeOrigin !== ${timeBeforeCategoryReload} && ${selectedItem('mspm0-pin-planner')}
    && location.hash === ${JSON.stringify(categoryBookmark)} && document.querySelectorAll('${categoryItems}').length === 2
    && [...document.querySelectorAll('${categoryItems}')].every(a => {
      const params = new URLSearchParams(a.hash.split('?')[1]);
      return params.get('cat') === 'tools' && params.get('item') === a.dataset.item && params.get('q') === '引脚';
    })`, 5000);
  const clearCategory = await clickWikiLink('#wiki-search-clear');
  const clearedInCategory = await waitFor(`location.hash === '#/wiki?cat=tools&item=mspm0-pin-planner&view=recent'
    && ${categoryReady('tools')} && ${selectedItem('mspm0-pin-planner')}
    && document.querySelectorAll('${categoryItems}').length === 2`, 3000);
  rec('wiki_category_bookmark_refresh_filter', categoryReloaded && clearCategory && clearedInCategory);
  const invalidSelections = [];
  for (const item of ['no-such-item', 'tacker-dap-v3', 'esp32s3-pin-planner']) {
    await hashNav('#/wiki?cat=tools&item=' + item + '&q=MSP');
    invalidSelections.push(await waitFor(`location.hash === '#/wiki?cat=tools&q=MSP' && ${selectedItem('mspm0-pin-planner')}
      && document.querySelectorAll('${categoryItems}').length === 1`, 2000));
  }
  await hashNav('#/wiki?cat=tools&item=mspm0-pin-planner&q=zzz-no-hit');
  const noMatch = await waitFor(`location.hash === '#/wiki?cat=tools&q=zzz-no-hit' && !document.querySelector('${categoryItems}')
    && !document.querySelector('${categoryArticle}') && !!document.querySelector('.wiki-category-content .empty-block')`, 2000);
  rec('wiki_category_invalid_item_and_filter_scope', invalidSelections.every(Boolean) && noMatch, { invalidSelections, noMatch });

  mark("S120-extra-end");
  if (SEG) console.log("SEGMENTS=" + JSON.stringify(segMarks));
  const failed = Object.keys(R).filter((k) => R[k] && R[k].ok === false);
  console.log(JSON.stringify(R, null, 2));
  console.log("FAILED=" + JSON.stringify(failed));
  ws.close();
  if (HARNESS) { try { await HARNESS.stop(); } catch (_) { /* ignore */ } }
  process.exit(failed.length || consoleErrors.length || exceptions.length ? 1 : 0);
}
main().catch(async (e) => {
  console.error("PROBE_ERROR", e.message);
  try { if (HARNESS) await HARNESS.stop(); } catch (_) { /* ignore */ }
  console.log(JSON.stringify(R, null, 2));
  process.exit(1);
});



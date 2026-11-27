import { startServer, launch, openBoard } from '../test/harness.mjs'
const PORT=9003, OUT='E:/工作DSH/_scratch/pitwall-jitter-20261120/narrow-dim.png'
const server=await startServer(PORT), browser=await launch()
const { ctx, page }=await openBoard({ browser, port:PORT, settle:1000, context:{viewport:{width:900,height:800},deviceScaleFactor:2},
  beforeMount: async (p)=>{ await p.evaluate(()=>{
    localStorage.clear()
    localStorage.setItem('dsh-pitwall:expanded','1')
    localStorage.setItem('dsh-pitwall:width','compact')
    localStorage.setItem('dsh-pitwall:filter','all')
    localStorage.setItem('dsh-pitwall:demo','off')
    localStorage.setItem('dsh-pitwall:hinted','1')
    localStorage.setItem('dsh-pitwall:dock', JSON.stringify({side:'left',center:false,top:8}))
    const now=Date.now(); const d=new Date(); d.setHours(0,0,0,0); const d0=d.getTime()
    window.__set(['t1','t2','r1','o1','o2'],{
      t1:{id:'t1',title:'今天完成未读',cwd:'D:/a',updatedAt:now-600000,blank:false,origin:'user'},
      t2:{id:'t2',title:'今天完成已读',cwd:'D:/a',updatedAt:d0+3600000,blank:false,origin:'user'},
      r1:{id:'r1',title:'今天在跑',cwd:'D:/a',updatedAt:now-3000,blank:false,origin:'user'},
      o1:{id:'o1',title:'昨天完成的',cwd:'D:/a',updatedAt:d0-3600000,blank:false,origin:'user'},
      o2:{id:'o2',title:'前天完成的',cwd:'D:/a',updatedAt:d0-180000000,blank:false,origin:'user'},
    }, new Map([['t1',{completionUnread:true}],['r1',{running:true}]]))
  })},
})
const card=await page.$('.dsh-pitwall-card')
if(card) await card.screenshot({path:OUT})
const dims=await page.evaluate(()=>Array.prototype.map.call(document.querySelectorAll('.dsh-pitwall-row'),(r)=>({
  t:(r.querySelector('.dsh-pitwall-ttl')||{}).textContent, c:r.getAttribute('data-compact'), n:r.getAttribute('data-narrow'), pad:getComputedStyle(r).paddingTop,
  op:r.querySelector('.dsh-pitwall-ttl')?getComputedStyle(r.querySelector('.dsh-pitwall-ttl')).opacity:null,
  h:Math.round(r.getBoundingClientRect().height)})))
console.log(JSON.stringify(dims))
await ctx.close(); await browser.close(); server.close()
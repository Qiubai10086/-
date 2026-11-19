const brands={
  vivo:{name:'vivo / iQOO',battery:'设置 → 电池 → 后台耗电管理 → 查之 → 允许后台耗电',
    start:'设置 → 应用与权限 → 权限管理 → 自启动 → 查之',lock:'打开最近任务，下拉查之卡片或点卡片菜单，选择锁定。'},
  oppo:{name:'OPPO / realme / OnePlus',battery:'设置 → 电池 → 应用耗电管理 → 查之 → 允许后台活动',
    start:'设置 → 应用 → 自启动管理 → 查之',lock:'打开最近任务，点查之卡片右上角的菜单，选择锁定。'},
  xiaomi:{name:'小米 / Redmi / POCO',battery:'设置 → 应用管理 → 查之 → 省电策略 → 无限制',
    start:'设置 → 应用设置 → 权限管理 → 后台自启动 → 查之',lock:'打开最近任务，长按查之卡片，点锁形图标。'},
  huawei:{name:'华为 / 荣耀',battery:'设置 → 电池 → 应用耗电管理 → 查之',
    start:'设置 → 电池 → 应用启动管理 → 查之 → 关闭自动管理，再打开「允许自启动」和「允许后台活动」',
    lock:'打开最近任务，下拉查之卡片，看到锁形图标就可以。'},
  samsung:{name:'三星',battery:'设置 → 应用程序 → 查之 → 电池 → 不受限制。也可在「后台使用限制」的「从不自动休眠的应用」中添加查之。'},
  other:{name:'Android',battery:'设置 → 应用 → 查之 → 电池，查找「允许后台使用」或「不受限制」。'},
};

const lockIllustration='<svg class="reminder-guide-lock" viewBox="0 0 48 38" width="48" height="38" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="29" height="31" rx="5"/><path d="M10 9h12M10 15h7m18 4v-4a4 4 0 0 1 8 0v4"/><rect x="32" y="19" width="14" height="11" rx="2"/><path d="M39 24v2"/></svg>';

function stepCard({title,copy,actions,illustration=''}) {
  return `<section class="x-group reminder-guide-step"><h3>${title}</h3><div class="reminder-guide-copy"><p class="x-help">${copy}</p>${illustration}</div><div class="reminder-guide-actions">${actions}</div></section>`;
}
const action=(key,label)=>`<button type="button" class="x-tbtn" data-guide-settings="${key}">${label}</button>`;
const confirm=(key,done,label='标为已完成',doneLabel='已完成')=>`<button type="button" class="x-tbtn" data-guide-confirm="${key}" aria-pressed="${Boolean(done)}">${done?'✓ '+doneLabel:label}</button>`;

export function reminderGuideHtml(state) {
  const brand=brands[state.brand]||brands.other;
  const battery=stepCard({title:'1. 允许后台耗电',copy:brand.battery,actions:state.battery?'<span role="status">✓ 已允许</span>':action('battery','允许后台耗电')});
  const start=brand.start?stepCard({title:'2. 打开自启动',copy:brand.start,actions:action('autoStart','打开设置')+confirm('autoStart',state.autoStart)}):'';
  const lock=brand.lock?stepCard({title:'3. 在多任务界面锁定',copy:brand.lock,actions:confirm('lockTask',state.lockTask),illustration:lockIllustration}):'';
  const permissions=stepCard({title:'提醒权限',copy:'通知负责显示提醒，精确闹钟让系统尽量按设定时间送到。',
    actions:(state.notifications?'<span>✓ 通知已开启</span>':action('notifications','开启通知'))+
      (state.exact?'<span>✓ 精确闹钟可用</span>':action('exact','开启精确闹钟'))});
  return `<p class="x-help">${brand.name} · 做完下面几项，让系统尽量准时送出提醒。各机型的设置名称可能略有不同。</p>${battery}${start}${lock}${permissions}${confirm('configured',state.configured,'已设置','已设置')}<button type="button" class="x-primary" data-guide-test${state.notifications?'':' disabled'}>发一条测试提醒</button>`;
}

export function createReminderGuide({plugin,panels,beforeOpen}) {
  let body,state,message='',defaultsHint='',opening=false;
  const active=()=>body?.closest('dialog')?.open;
  function render(){
    if(!active())return;
    const scroll=body.scrollTop;
    body.innerHTML=(defaultsHint?'<p class="x-help" data-guide-defaults role="status"></p>':'')+
      reminderGuideHtml(state)+'<p class="x-help" data-guide-message role="status"></p>';
    if(defaultsHint)body.querySelector('[data-guide-defaults]').textContent=defaultsHint;
    body.querySelector('[data-guide-message]').textContent=message;
    body.scrollTop=scroll;
  }
  async function open(trigger,{automatic=false,hint=''}={}){
    if(opening||active())return;
    opening=true;
    try{
      const info=await (automatic?plugin.takeGuide():plugin.guideStatus());
      if(automatic&&!info.show)return;
      await beforeOpen?.();
      state=info;message='';defaultsHint=hint;
      body=panels.openReminder({title:'让提醒更准时',trigger,full:true});
      render();
      body.addEventListener('click',async event=>{
        const button=event.target.closest('button');
        if(!button)return;
        try{
          if(button.dataset.guideSettings){
            const step=button.dataset.guideSettings;
            if(step==='notifications'){
              const permission=await plugin.requestNotifications();
              if(!permission.permission)await plugin.openGuideSettings({step});
              state=await plugin.guideStatus();
            }else{
              const {destination}=await plugin.openGuideSettings({step});
              message=destination==='app_details'?'已打开查之的应用详情。也可按上面的路径手动找到这个开关。':
                destination==='unavailable'?'这个入口打不开，请按上面的路径手动设置。':'';
            }
          }else if(button.dataset.guideConfirm){
            const step=button.dataset.guideConfirm;
            state=await plugin.confirmGuideStep({step,done:!state[step]});
            if(step==='configured')globalThis.dispatchEvent(new CustomEvent('reminder-guide-configured',{detail:state}));
          }else if(button.hasAttribute('data-guide-test')){
            const {exact}=await plugin.sendGuideTest();
            message=exact?'已安排，约 10 秒后查看通知。':'已安排，最快约 10 秒。系统可能稍晚送达。';
          }
        }catch{message='这次操作没有完成，请稍后再试。';}
        render();
      });
    }finally{opening=false;}
  }
  async function refresh(){
    if(!active())return;
    try{state=await plugin.guideStatus();render();}catch{}
  }
  return {open,refresh};
}

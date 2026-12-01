const frame=document.querySelector('iframe');
const controls=document.querySelector('header');
const view={u33:'regular',theme:'light',exams:'normal'};
controls.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button)return;
  const field=button.dataset.state?'state':'theme';
  view[field==='state'?'u33':'theme']=button.dataset[field];
  for(const option of controls.querySelectorAll(`[data-${field}]`)){
    option.setAttribute('aria-pressed',String(option===button));
  }
  frame.src='/exams?'+new URLSearchParams(view);
});

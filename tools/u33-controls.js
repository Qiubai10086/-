const frame=document.querySelector('iframe');
const controls=document.querySelector('header');
const view={u33:'regular',theme:'light',exams:'normal'};
const sizeButtons=[...controls.querySelectorAll('[data-size]')];
function setSize(size){
  document.body.dataset.size=size;
  for(const option of sizeButtons)option.setAttribute('aria-pressed',String(option.dataset.size===size));
}
if(innerWidth<924)setSize('mobile');
controls.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button)return;
  const field=button.dataset.size?'size':button.dataset.state?'state':'theme';
  if(field==='size'){
    if(document.body.dataset.size!==button.dataset.size)setSize(button.dataset.size);
    return;
  }
  view[field==='state'?'u33':'theme']=button.dataset[field];
  for(const option of controls.querySelectorAll(`[data-${field}]`)){
    option.setAttribute('aria-pressed',String(option===button));
  }
  frame.src='/exams?'+new URLSearchParams(view);
});

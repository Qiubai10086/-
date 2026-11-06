// Both desktop schedules retain this one axis while their columns change.
export const periodStarts=['08:00','08:50','10:00','10:50','13:30','14:20','15:30','16:20','18:00','18:50','20:00','20:50'];
export const periodEnds=['08:45','09:35','10:45','11:35','14:15','15:05','16:15','17:05','18:45','19:35','20:45','21:35'];
export const periodRow=period=>period+1+(period>4?1:0)+(period>8?1:0);
export function scheduleAxisHtml(){
  return Array.from({length:12},(_,i)=>`<div class="x-p tt-start-${i+1}"><b>${i+1}</b>${periodStarts[i]?`<small><span class="tt-clock-start">${periodStarts[i]}</span><span class="tt-clock-end">${periodEnds[i]}</span></small>`:''}</div>`).join('');
}
export function createScheduleAxis(){
  const host=document.createElement('div');host.id='shared-schedule-axis';host.className='x-gcard';host.hidden=true;
  host.setAttribute('aria-label','节次与时间');
  host.innerHTML=`<div class="x-page"><div class="x-grid"><div class="x-dh schedule-axis-header" aria-hidden="true"><b>一</b><small>日期</small></div>${scheduleAxisHtml()}<div class="x-band tt-lunch">午休</div><div class="x-band tt-evening">晚间</div></div></div>`;
  document.querySelector('.x-panes').append(host);
  return {show(visible){host.hidden=!visible;}};
}

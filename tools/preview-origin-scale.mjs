// U23 timing comparison: transform the menu, then invert both axes and the
// translation on its content so the label and rows keep their rendered size.
export function scaleShape({panel,content,label,geometry,animate,opening,duration,progress}){
  const {x,y,w,h,buttonWidth,buttonHeight,startRadius,endRadius}=geometry;
  panel.style.transformOrigin='0 0';
  panel.style.willChange='transform';
  const from=opening?0:progress,to=opening?1:0;
  const outer=[],inner=[];
  for(let index=0;index<=24;index++){
    const offset=index/24,t=from+(to-from)*offset;
    const tx=x*(1-t),ty=y*(1-t);
    const sx=(buttonWidth+(w-buttonWidth)*t)/w,sy=(buttonHeight+(h-buttonHeight)*t)/h;
    const radius=startRadius+(endRadius-startRadius)*t;
    outer.push({offset,transform:`translate(${tx}px,${ty}px) scale(${sx},${sy})`,borderRadius:`${radius/sx}px / ${radius/sy}px`});
    inner.push({offset,transform:`scale(${1/sx},${1/sy}) translate(${-tx}px,${-ty}px)`});
  }
  const cycle=animate(panel,outer,duration);
  for(const text of [content,label]){
    text.style.transformOrigin=`${-text.offsetLeft-panel.clientLeft}px ${-text.offsetTop-panel.clientTop}px`;
    text.style.willChange='transform, opacity';
    animate(text,inner,duration);
  }
  return cycle;
}

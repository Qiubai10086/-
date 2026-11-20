import test from 'node:test';
import assert from 'node:assert/strict';
import {reminderGuideHtml} from '../web/native/reminder-guide.mjs';

test('four OEM groups have manual steps, Samsung and other Android only show the battery step',()=>{
  for(const brand of ['vivo','oppo','xiaomi','huawei']){
    const html=reminderGuideHtml({brand});
    assert.match(html,/打开自启动/);
    assert.match(html,/在多任务界面锁定/);
    assert.match(html,/<svg /);
  }
  for(const brand of ['samsung','other','unknown']){
    const html=reminderGuideHtml({brand});
    assert.match(html,/允许后台耗电/);
    assert.doesNotMatch(html,/打开自启动|在多任务界面锁定/);
  }
});

test('the guide uses system grants and independent manual checklist state',()=>{
  const html=reminderGuideHtml({brand:'vivo',battery:true,notifications:true,exact:false,autoStart:true,lockTask:false});
  assert.match(html,/已允许/);
  assert.match(html,/通知已开启/);
  assert.match(html,/开启精确闹钟/);
  assert.match(html,/data-guide-confirm="autoStart" aria-pressed="true"/);
  assert.match(html,/data-guide-confirm="lockTask" aria-pressed="false"/);
  assert.doesNotMatch(html,/data-guide-test disabled/);
  assert.match(reminderGuideHtml({brand:'vivo'}),/data-guide-test disabled/);
});

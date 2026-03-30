/**
 * 定时发送消息功能
 */

let pendingScheduleMessage = null;

// 初始化定时发送
function initScheduleMessage() {
  // 打开定时弹窗
  $(document).on('click', '#schedule-btn', function() {
    const content = $('#message-input').val().trim();
    if (!content) {
      showToast('请先输入消息内容', 'warning');
      return;
    }
    if (!currentFriend) {
      showToast('请先选择聊天对象', 'warning');
      return;
    }
    
    pendingScheduleMessage = {
      content: content,
      to: currentFriend.id,
      from: currentUser.id,
      type: 'text'
    };
    
    // 设置默认时间为5分钟后
    const now = new Date();
    now.setMinutes(now.getMinutes() + 5);
    const timeStr = now.toISOString().slice(0, 16);
    $('#schedule-time-input').val(timeStr);
    
    // 显示预览
    $('#schedule-preview').text(content);
    $('#schedule-modal').removeClass('hidden');
  });
  
  // 关闭弹窗
  $(document).on('click', '#schedule-modal-close, #schedule-cancel', function() {
    $('#schedule-modal').addClass('hidden');
    pendingScheduleMessage = null;
  });
  
  // 确认定时
  $(document).on('click', '#schedule-confirm', function() {
    if (!pendingScheduleMessage) return;
    
    const timeInput = $('#schedule-time-input').val();
    if (!timeInput) {
      showToast('请选择发送时间', 'warning');
      return;
    }
    
    const sendTime = new Date(timeInput).getTime();
    if (sendTime <= Date.now()) {
      showToast('发送时间必须在当前时间之后', 'error');
      return;
    }
    
    // 添加到定时任务
    const taskId = scheduleMessage(pendingScheduleMessage, sendTime);
    
    showToast('消息已定时：' + new Date(sendTime).toLocaleString(), 'success');
    $('#schedule-modal').addClass('hidden');
    $('#message-input').val('');
    pendingScheduleMessage = null;
  });
}

// 显示定时任务列表（可选）
function showScheduledMessages() {
  const tasks = JSON.parse(localStorage.getItem('scheduledMessages') || '[]');
  if (tasks.length === 0) {
    showToast('暂无定时消息', 'info');
    return;
  }
  
  // 这里可以扩展显示定时任务列表的弹窗
  console.log('定时任务列表:', tasks);
}

$(document).ready(function() {
  initScheduleMessage();
});

import { onBeforeUnmount } from 'vue';

import { createLatestRequest } from '../utils/async-request';

/** 请求作用域随组件销毁，避免卸载后继续写入页面状态。 */
export function useLatestRequest() {
  const request = createLatestRequest();
  onBeforeUnmount(request.invalidate);
  return request;
}

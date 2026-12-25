/**
 * 权限资源维护的**纯逻辑**（不依赖请求客户端，可脱离别名单独测试）
 *
 * 单独成模块的理由与 `./tenant` 相同：组树、格式校验、父子联动这些规则一旦写错，
 * 现象是"树少了一个节点""表单提交了非法结构"，很难从页面代码里看出来，
 * 因此要能脱离 `#/api/request` 直接用例化。
 *
 * 契约依据：`kmp3/docs/API.md` §5.7「权限资源维护 CRUD」。
 */

/** 资源节点类型（目录 → 菜单 → 按钮三层） */
export type PermissionResourceType = 'BUTTON' | 'DIRECTORY' | 'MENU';

/** 资源所属层：租户层 / 平台层。当前页面固定维护 `TENANT`。 */
export type PermissionTier = 'PLATFORM' | 'TENANT';

/** 资源节点 */
export interface PermissionResource {
  /** 点分小写路径（如 `attendance.rollcall.page`），全局唯一——**含已退役行** */
  code: string;
  type: PermissionResourceType;
  /** 父节点标识；DIRECTORY 可为 null（根目录） */
  parentCode: null | string;
  name: string;
  /** **图标名**（如 `users`），不是 URL、不是图标库编码 */
  icon: null | string;
  /** 仅 MENU 有 */
  route: null | string;
  /** 仅 MENU 有 */
  component: null | string;
  visible: boolean;
  sort: number;
  /** 权限码；BUTTON 必填、MENU 可空、DIRECTORY 恒为空 */
  permissionCode: null | string;
  tier: PermissionTier;
  /** 单查时有嵌套子节点；清单接口是扁平的，需 `buildResourceTree` */
  children?: PermissionResource[];
}

/**
 * 资源标识格式：点分小写路径，不含冒号
 *
 * 依据 §5.7「字段约束」：`code` 是"点分小写路径，如 `attendance.rollcall.page`；
 * 不含冒号，全局唯一"。这里只做**格式**校验——唯一性由后端 `10017` 判定
 * （前端看不到已退役行，判不了）。
 */
const CODE_PATTERN = /^[a-z0-9]+(?:\.[a-z0-9]+)+$/;

/**
 * 权限码格式：三段小写 `context:resource:action`
 *
 * 中段与末段允许连字符——后端实际用的是 `staff:employee:list`、
 * `staff:employee:assign-teaching` 这种形态，收紧到纯字母会把它们挡在外面。
 */
const PERMISSION_CODE_PATTERN =
  /^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/;

export function isValidResourceCode(code: string): boolean {
  return CODE_PATTERN.test(code);
}

export function isValidPermissionCode(code: string): boolean {
  return PERMISSION_CODE_PATTERN.test(code);
}

/**
 * 扁平清单 → 树
 *
 * 清单接口返回的是**扁平数组**（§5.7：前端按 `resource.parentCode` 自行组树）。
 *
 * 两个必须处理的边界：
 *  - **孤儿节点**（`parentCode` 指向的节点不在清单里）：不能丢——丢了等于这个节点
 *    在前端"消失"，而后端还认为它存在（改删都会成功）。挂到根上并保留原 `parentCode`，
 *    让它可见可维护。
 *  - **排序**：按 `sort` 升序、同 `sort` 按 `code` 字典序（与后端清单的排序口径一致），
 *    保证同一份数据每次渲染顺序稳定。
 */
export function buildResourceTree(
  list: PermissionResource[],
): PermissionResource[] {
  const byCode = new Map<string, PermissionResource>();
  for (const item of list) {
    // 浅拷贝并清空 children：清单接口是扁平的，不复用可能存在的嵌套，
    // 否则同一节点会被挂两次（一次在树里、一次在 map 的原始引用上）。
    byCode.set(item.code, { ...item, children: [] });
  }

  const roots: PermissionResource[] = [];
  for (const node of byCode.values()) {
    const parent = node.parentCode ? byCode.get(node.parentCode) : undefined;
    if (parent) {
      parent.children?.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortNodes = (nodes: PermissionResource[]) => {
    nodes.sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code));
    for (const node of nodes) {
      if (node.children && node.children.length > 0) {
        sortNodes(node.children);
      }
    }
  };
  sortNodes(roots);

  return roots;
}

/**
 * 取某节点的祖先链（含自身），从根到该节点
 *
 * 用于"选中节点时自动展开其祖先"——树默认只展开第一层，
 * 否则选中一个深节点却看不见它。
 */
export function findAncestorChain(
  list: PermissionResource[],
  code: string,
): string[] {
  const byCode = new Map(list.map((item) => [item.code, item]));
  const chain: string[] = [];
  let current = byCode.get(code);
  // 上限防御环状 parentCode（后端应当拦住，但前端不该因此死循环）
  let guard = list.length + 1;
  while (current && guard-- > 0) {
    chain.unshift(current.code);
    current = current.parentCode ? byCode.get(current.parentCode) : undefined;
  }
  return chain;
}

/**
 * 某类型允许挂载的父节点类型
 *
 * 2026-09-25 维护者口径：根节点可为目录或菜单；目录可继续分组；
 * 菜单既可挂在目录下，也可挂在菜单下（用于多级菜单）；按钮仍必须挂菜单。
 */
export const ALLOWED_PARENT_TYPES: Record<
  PermissionResourceType,
  PermissionResourceType[]
> = {
  BUTTON: ['MENU'],
  DIRECTORY: ['DIRECTORY'],
  MENU: ['DIRECTORY', 'MENU'],
};

/**
 * 表单字段是否适用于某类型
 *
 * §5.7：`route`/`component` **只有 MENU 允许且必填**（目录、按钮必须为空）；
 * `permissionCode` **BUTTON 必填**、MENU 可空、DIRECTORY 必须为空。
 *
 * 表单据此显隐字段——但**隐藏的字段仍要显式提交空值**：
 * 更新是全量替换，不提交 ≠ 保持原值，而是被清空（这恰好是这里想要的语义）。
 */
export function isFieldVisible(
  type: PermissionResourceType,
  field: 'component' | 'permissionCode' | 'route',
): boolean {
  if (field === 'route' || field === 'component') {
    return type === 'MENU';
  }
  return type !== 'DIRECTORY';
}

/** 某字段在该类型下是否必填 */
export function isFieldRequired(
  type: PermissionResourceType,
  field: 'component' | 'permissionCode' | 'route',
): boolean {
  if (field === 'route' || field === 'component') {
    return type === 'MENU';
  }
  return type === 'BUTTON';
}

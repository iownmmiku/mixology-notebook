import type { Recipe } from '../types';
import { ibaSeeds } from './iba';
import { extraSeeds } from './extras';
import { mocktailSeeds } from './mocktails';
import { signatureSeeds } from './signature';
import { collectedClassicSeeds } from './collectedClassics';
import { collectedModernSeeds } from './collectedModern';
import { collectedMocktailSeeds } from './collectedMocktails';
import { moreClassicSeeds } from './moreClassics';
import { moreModernSeeds } from './moreModern';
import { moreMocktailSeeds } from './moreMocktails';
import { make } from './shared';

const allSeeds = [
  ...ibaSeeds, ...extraSeeds, ...mocktailSeeds, ...signatureSeeds,
  ...collectedClassicSeeds, ...collectedModernSeeds, ...collectedMocktailSeeds,
  ...moreClassicSeeds, ...moreModernSeeds, ...moreMocktailSeeds,
];

export const builtInRecipes: Recipe[] = allSeeds.map(make);

/** Common home-bar items, grouped so the pantry can be filled by tapping. */
export const pantryGroups: { label: string; items: string[] }[] = [
  {
    label: '烈酒',
    items: [
      '金酒', '伏特加', '白朗姆酒', '金色朗姆酒', '深色朗姆酒', '陈年朗姆酒', '牙买加朗姆酒', '波本威士忌',
      '黑麦威士忌', '苏格兰威士忌', '爱尔兰威士忌', '银龙舌兰', '麦斯卡', '干邑', '苹果白兰地', '皮斯科',
      '卡莎萨', '老汤姆金酒', '苦艾酒',
    ],
  },
  {
    label: '利口酒与开胃酒',
    items: [
      '甜味美思', '干味美思', '金巴利', '阿佩罗', '君度橙酒', '玛拉斯奇诺利口酒', '咖啡利口酒', '杏仁利口酒',
      '樱桃利口酒', '黑加仑利口酒', '蓝柑橘利口酒', '绿薄荷利口酒', '白可可利口酒', '加利亚诺', '本笃会',
      '绿色查特酒', '黄查特酒', '圣日耳曼', '费尔南布兰卡苦酒', '阿玛罗', '普罗塞克起泡酒', '香槟', '干白葡萄酒',
    ],
  },
  {
    label: '果汁与水果',
    items: [
      '鲜榨柠檬汁', '鲜榨青柠汁', '柠檬', '青柠', '橙子', '橙汁', '西柚汁', '菠萝汁', '蔓越莓汁', '番茄汁',
      '苹果汁', '葡萄汁', '黄瓜', '西瓜', '香蕉', '草莓', '芒果', '百香果',
    ],
  },
  {
    label: '糖浆与甜味',
    items: ['糖浆', '蜂蜜糖浆', '石榴糖浆', '姜糖浆', '杏仁糖浆', '龙舌兰糖浆', '蜂蜜', '方糖', '细砂糖'],
  },
  { label: '气泡与软饮', items: ['苏打水', '汤力水', '可乐', '姜汁啤酒', '姜汁汽水', '柠檬汽水'] },
  {
    label: '苦精与其他',
    items: [
      '安格仕苦精', '佩肖苦精', '橙味苦精', '蛋清', '蛋黄', '淡奶油', '椰浆', '薄荷叶', '罗勒叶', '浓缩咖啡',
      '伍斯特酱', '辣椒酱', '盐', '黑胡椒', '丁香',
    ],
  },
];

export const commonPantry = [...new Set(pantryGroups.flatMap(group => group.items))];

import { getCollection } from 'astro:content';

export const profile = 'https://github.com/Magixyne';

// Pinned repositories in the order shown on the public GitHub profile.
export const projects = [
  {
    owner: 'SwufeFox',
    repo: 'SillyTavern-Telegram-Multiplayer',
    description: '把 SillyTavern 接入 Telegram，在手机上与 AI 角色对话。',
    icon: 'chat',
  },
  {
    owner: 'SwufeFox',
    repo: 'WorldQuantUser',
    description: '用于 WorldQuant BRAIN 的因子回测、实验记录和结果对比工具。',
    icon: 'chart',
  },
  {
    owner: 'yetone',
    repo: 'magpie',
    description: '把多个模型订阅接入同一个编程助手，额度用尽时自动切换。',
    icon: 'layers',
  },
  {
    owner: 'SwufeFox',
    repo: 'Qwen-TensorSemantics',
    description: '研究语言模型如何读取金融张量，理解数值与文字之间的关系。',
    icon: 'tensor',
  },
] as const;

export async function articles() {
  const entries = await getCollection('posts');
  return entries.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export const dateLabel = (date: Date) => date.toISOString().slice(0, 10);

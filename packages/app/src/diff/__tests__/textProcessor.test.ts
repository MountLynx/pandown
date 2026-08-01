import { describe, it, expect } from 'vitest';
import { isLineFormatted, processText, mergeToParagraphs } from '../textProcessor.ts';

describe('isLineFormatted', () => {
  it('应识别句行格式', () => {
    const text = '今天天气真好。\n我们出去散步吧！\n\n花园里的花开了。';
    expect(isLineFormatted(text)).toBe(true);
  });

  it('应识别段落格式为非句行格式', () => {
    const text = '今天天气真好。我们出去散步吧！\n\n花园里的花开了。小鸟在唱歌。';
    expect(isLineFormatted(text)).toBe(false);
  });

  it('空字符串应返回 true', () => {
    expect(isLineFormatted('')).toBe(true);
  });

  it('只有空行的文本应返回 true', () => {
    expect(isLineFormatted('\n\n')).toBe(true);
  });
});

describe('processText', () => {
  it('应把段落文本拆为句行', () => {
    const input = '今天天气真好。我们出去散步吧！\n\n花园里的花开了。小鸟在唱歌。';
    const expected = '今天天气真好。\n我们出去散步吧！\n\n花园里的花开了。\n小鸟在唱歌。';
    expect(processText(input)).toBe(expected);
  });

  it('句行格式文本保持不变', () => {
    const input = '今天天气真好。\n我们出去散步吧！\n\n花园里的花开了。';
    expect(processText(input)).toBe(input);
  });

  it('应去掉每句首尾空白', () => {
    const input = '  今天天气真好。  我们出去散步吧！';
    const expected = '今天天气真好。\n我们出去散步吧！';
    expect(processText(input)).toBe(expected);
  });

  it('英文句子终结符也应拆分', () => {
    const input = 'Hello world! How are you? I am fine.';
    const result = processText(input);
    const lines = result.split('\n');
    expect(lines).toHaveLength(3);
  });

  it('连续终结符不重复拆分', () => {
    const input = '太棒了！！！真的好。';
    const result = processText(input);
    const lines = result.split('\n');
    expect(lines).toHaveLength(2);
  });

  it('已是句行格式不应触发二次拆分', () => {
    const input = '今天天气真好。\n我们出去散步吧！';
    expect(processText(input)).toBe(input);
  });

  it('英文小数不拆分', () => {
    const input = 'The value is 3.14 and stable.';
    const result = processText(input);
    const lines = result.split('\n');
    expect(lines).toHaveLength(1);
  });

  it('Fig. S2 等缩写不拆分', () => {
    const input = 'See Fig. S2 for details. Results are shown.';
    const result = processText(input);
    const lines = result.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('Fig. S2');
  });

  it('et al. 等学术缩写不拆分', () => {
    const input = 'Zhang et al., 2023 reported. Later confirmed.';
    const result = processText(input);
    const lines = result.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('et al., 2023');
  });

  it('英文正常句尾 . 后大写拆句', () => {
    const input = 'The sludge was thick. The next step was filtration.';
    const result = processText(input);
    const lines = result.split('\n');
    expect(lines).toHaveLength(2);
  });
});

describe('mergeToParagraphs', () => {
  it('应把句行格式合并回段落', () => {
    const input = '今天天气真好。\n我们出去散步吧！\n\n花园里的花开了。';
    const expected = '今天天气真好。我们出去散步吧！\n\n花园里的花开了。';
    expect(mergeToParagraphs(input)).toBe(expected);
  });

  it('单段落句行合并', () => {
    const input = '句子一。\n句子二！\n句子三。';
    const expected = '句子一。句子二！句子三。';
    expect(mergeToParagraphs(input)).toBe(expected);
  });
});

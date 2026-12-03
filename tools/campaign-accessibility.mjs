// Shared browser audit for real campaign screens. Canvas scene readability is
// inspected separately; this measures semantic HTML and frequent touch controls.
import AxeBuilder from '@axe-core/playwright';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function auditCampaignAccessibility(page, { name, directory }) {
  await page.evaluate(() => document.fonts.ready);
  const result = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
  const touch = await page.evaluate(() => {
    const failures = [];
    for (const control of document.querySelectorAll('button, input:not([type="hidden"]), select, .nav-link')) {
      if (control.disabled || !control.getClientRects().length || getComputedStyle(control).visibility === 'hidden') continue;
      let box = control.getBoundingClientRect();
      if (['checkbox','radio'].includes(control.type)) {
        const label = control.closest('label') || [...control.labels || []][0];
        if (label) box = label.getBoundingClientRect();
      }
      if (box.width < 43.5 || box.height < 43.5) failures.push({
        label: control.getAttribute('aria-label') || control.textContent?.trim().slice(0,80) || control.name || control.type,
        width: Math.round(box.width * 10) / 10, height: Math.round(box.height * 10) / 10,
      });
    }
    return failures;
  });
  const summary = { screen:name, url:new URL(page.url()).pathname, violations:result.violations.map(rule => ({
    id:rule.id,impact:rule.impact,help:rule.help,nodes:rule.nodes.map(node => ({target:node.target,summary:node.failureSummary})),
  })), needsManualReview:result.incomplete.map(rule => ({id:rule.id,help:rule.help,nodes:rule.nodes.length})),
  passedRules:result.passes.length, frequentTouchTargetsBelow44px:touch };
  await writeFile(join(directory, name + '-accessibility.json'), JSON.stringify(summary,null,2));
  if (summary.violations.length || touch.length) throw new Error('Accessibility failures on ' + name + ': ' + JSON.stringify({violations:summary.violations,touch}));
  return summary;
}

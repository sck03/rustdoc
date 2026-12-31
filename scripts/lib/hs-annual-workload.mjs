import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

// Both database gates use the same rows, assertions and first-attempt probes.
export async function measureHsAnnualImports({ invoke, measure, idle, year }) {
  const rows = 12000, updatedRows = 1200;
  const baseline = (await invoke('ListHsCodes', undefined, { pageSize: 1 })).totalCount;
  const header = 'HS编码,商品名称,第一单位,第二单位,出口退税率,普通税率,最惠国税率,出口税率,消费税率,增值税率,申报要素,备注';
  for (const phase of ['initial', 'update', 'unchanged']) {
    const csv = Buffer.from(header + '\n' + Array.from({ length: rows }, (_, index) => [
      '91' + String(index).padStart(8, '0'), '合成针织棉制成人短袖衫' + String(index).padStart(5, '0'), '件', '',
      '13%', '8%', '5%', '0%', '0%', '13%', '棉制；针织；成人用；不带附件；中国制造',
      phase !== 'initial' && index < updatedRows ? '更新后的合成验收备注' : '隔离测试资料，用于验证导入原子性、查询并发和清理。',
    ].join(',')).join('\n'));
    await measure(`hs-annual-${rows}-${phase}`, async () => {
      const start = performance.now();
      const preview = await invoke('PreviewHsCodesImportUpload', csv, {
        fileName: 'synthetic-annual.csv', mode: 'Incremental', sourceName: '合成性能验收资料', effectiveYear: year,
      });
      const previewMs = performance.now() - start;
      assert.equal(preview.invalidCount + preview.conflictCount, 0);
      assert.equal(preview.recognizedColumnCount, 12);
      const expected = phase === 'initial' ? [rows, 0, 0] : phase === 'update' ? [0, updatedRows, rows - updatedRows] : [0, 0, rows];
      assert.deepEqual([preview.addCount, preview.updateCount, preview.unchangedCount], expected);
      let settled = false, commitMs;
      const reads = [], commitStart = performance.now();
      const commit = invoke('CommitHsCodesImport', { token: preview.token, confirmClears: false })
        .then(result => ({ result }), error => ({ error }))
        .finally(() => { commitMs = performance.now() - commitStart; settled = true; });
      while (!settled) {
        await Promise.all(['ListCustomersPage', 'ListInvoices'].map(async operation => {
          const queryStart = performance.now();
          try {
            await invoke(operation, undefined, { pageNumber: 1, pageSize: 20 });
            reads.push({ operation, elapsedMs: performance.now() - queryStart, status: 200 });
          } catch (error) { reads.push({ operation, elapsedMs: performance.now() - queryStart, error: error.message }); }
        }));
        if (!settled) await sleep(25);
      }
      const outcome = await commit;
      if (outcome.error) throw outcome.error;
      assert(reads.length >= 2, 'Observe both ordinary queries during import');
      assert(reads.every(read => read.status === 200), JSON.stringify(reads.filter(read => read.status !== 200)));
      const latency = reads.map(read => read.elapsedMs).sort((a, b) => a - b);
      assert.equal((await invoke('ListHsCodes', undefined, { pageSize: 1 })).totalCount, baseline + rows);
      return { rows, columns: 12, inputBytes: csv.length, previewMs, commitMs, result: outcome.result,
        querySamples: reads.length, firstAttemptFailures: 0, queryP95Ms: latency[Math.ceil(latency.length * 0.95) - 1],
        queryMaxMs: latency.at(-1), reads, metrics: await idle() };
    });
  }
}

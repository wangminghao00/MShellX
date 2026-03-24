# `trec_223296` Trace 分析操作文档

## 1. 文档说明

本文档用于说明如何分析已有的 `trace` 数据，目标 `trace` 目录和工具目录如下：

- Trace 目录：`/home/ubuntu/MMI/trec_traces/trec_223296`
- 工具目录：`/home/ubuntu/TH`

本文档对应的完整流程为：

1. 检查环境和文件是否齐全
2. 使用 `UFO-readable` 生成 `instructions.txt`
3. 使用 `TsanTransformer` 生成 `meta.bin` 和 `trace.bin`
4. 使用 `SeqCheck_Java` 执行数据竞争检测
5. 使用 `SeqCheck_Java` 执行死锁检测
6. 查看分析结果

## 2. 目录假设

目标机器上的目录结构默认如下：

```text
/home/ubuntu/
|-- TH/
|   |-- Verification-3.x/bin/UFO-readable
|   |-- TsanTransformer/build/TsanTransformer
|   `-- SeqCheck_Java/bin/
`-- MMI/
    `-- trec_traces/
        `-- trec_223296/
```

## 3. 第一步：检查环境

先检查 Java、内存、磁盘空间、工具路径和 trace 目录。

```bash
java -version
free -h
df -h /home/ubuntu

ls -l /home/ubuntu/TH
ls -l /home/ubuntu/TH/Verification-3.x/bin/UFO-readable
ls -l /home/ubuntu/TH/TsanTransformer/build/TsanTransformer
ls -l /home/ubuntu/TH/SeqCheck_Java/bin

ls -l /home/ubuntu/MMI/trec_traces/trec_223296
```

如果执行文件没有可执行权限，先授权：

```bash
chmod +x /home/ubuntu/TH/Verification-3.x/bin/UFO-readable
chmod +x /home/ubuntu/TH/TsanTransformer/build/TsanTransformer
```

## 4. 第二步：生成 `instructions.txt`

使用 `UFO-readable` 将原始 trace 转换为可读格式，并将结果重定向到当前 trace 目录下的 `instructions.txt`。

```bash
/home/ubuntu/TH/Verification-3.x/bin/UFO-readable \
  --trace /home/ubuntu/MMI/trec_traces/trec_223296 \
  > /home/ubuntu/MMI/trec_traces/trec_223296/instructions.txt
```

执行完成后，检查文件是否生成：

```bash
ls -lh /home/ubuntu/MMI/trec_traces/trec_223296/instructions.txt
```

## 5. 第三步：生成 `meta.bin` 和 `trace.bin`

使用 `TsanTransformer` 对 trace 进行预处理。建议后台运行，并将日志写入文件。

```bash
nohup /home/ubuntu/TH/TsanTransformer/build/TsanTransformer \
  --trace /home/ubuntu/MMI/trec_traces/trec_223296 \
  > /home/ubuntu/MMI/trec_traces/trec_223296/tsantransformer.log 2>&1 &
```

查看转换进度：

```bash
tail -f /home/ubuntu/MMI/trec_traces/trec_223296/tsantransformer.log
```

转换完成后，检查结果文件：

```bash
ls -lh /home/ubuntu/MMI/trec_traces/trec_223296/instructions.txt
ls -lh /home/ubuntu/MMI/trec_traces/trec_223296/meta.bin
ls -lh /home/ubuntu/MMI/trec_traces/trec_223296/trace.bin
```

## 6. 第四步：执行数据竞争检测

使用 `SeqCheck_Java` 的 `datarace` 模式执行分析。下面命令使用 80GB JVM 堆内存，如果目标机器内存不足，需要改小。

```bash
nohup java -Xmx80000m -Xms80000m \
  -cp /home/ubuntu/TH/SeqCheck_Java/bin \
  Main datarace /home/ubuntu/MMI/trec_traces/trec_223296 \
  > /home/ubuntu/MMI/trec_traces/trec_223296/datarace_result.txt 2>&1 &
```

查看实时输出：

```bash
tail -f /home/ubuntu/MMI/trec_traces/trec_223296/datarace_result.txt
```

查看摘要信息：

```bash
grep -E "Total Bug|Passed Ratio|PassedRatio|Data Race Pair" \
  /home/ubuntu/MMI/trec_traces/trec_223296/datarace_result.txt | head -20
```

## 7. 第五步：执行死锁检测

使用 `SeqCheck_Java` 的 `deadlock` 模式执行分析。

```bash
nohup java -Xmx80000m -Xms80000m \
  -cp /home/ubuntu/TH/SeqCheck_Java/bin \
  Main deadlock /home/ubuntu/MMI/trec_traces/trec_223296 \
  > /home/ubuntu/MMI/trec_traces/trec_223296/deadlock_result.txt 2>&1 &
```

查看实时输出：

```bash
tail -f /home/ubuntu/MMI/trec_traces/trec_223296/deadlock_result.txt
```

查看摘要信息：

```bash
grep -E "Total Bug|Mean Distance|MeanDistance|Deadlock Pair" \
  /home/ubuntu/MMI/trec_traces/trec_223296/deadlock_result.txt | head -20
```

## 8. 第六步：结果判断

### 8.1 数据竞争结果

结果文件：

```text
/home/ubuntu/MMI/trec_traces/trec_223296/datarace_result.txt
```

重点关注：

- `Total Bug: 0`：表示未检测到数据竞争
- `Total Bug > 0`：表示检测到数据竞争，需要继续查看详细事件对

### 8.2 死锁结果

结果文件：

```text
/home/ubuntu/MMI/trec_traces/trec_223296/deadlock_result.txt
```

重点关注：

- `Total Bug: 0`：表示未检测到死锁
- `Total Bug > 0`：表示检测到死锁，需要继续查看详细事件对

## 9. 常用状态查看命令

查看分析进程是否仍在运行：

```bash
ps aux | grep "Main datarace"
ps aux | grep "Main deadlock"
ps aux | grep TsanTransformer
```

查看当前 trace 目录内容：

```bash
ls -lh /home/ubuntu/MMI/trec_traces/trec_223296
```

## 10. 预期输出文件

完成全部分析后，目录中通常至少会包含以下文件：

```text
/home/ubuntu/MMI/trec_traces/trec_223296/
|-- instructions.txt
|-- meta.bin
|-- trace.bin
|-- tsantransformer.log
|-- datarace_result.txt
`-- deadlock_result.txt
```

## 11. 注意事项

- 命令执行顺序不能错，必须先执行 `UFO-readable`，再执行 `TsanTransformer`，最后执行 `SeqCheck_Java`
- 交付文档中有时会写 `TraceTransformer`，但当前实际可执行程序路径是 `TsanTransformer`
- `-Xmx80000m -Xms80000m` 需要很大的内存，如果机器可用内存不足，可以改成较小值，例如：

```bash
-Xmx32000m -Xms32000m
```

- 大型 trace 分析耗时可能较长，建议使用 `nohup` 后台运行
- 结果文件可能非常大，建议用 `grep`、`head`、`tail` 查看，不要直接整文件打开

## 12. 一次性执行命令汇总

如果环境已经准备完成，可以直接按下面顺序执行：

```bash
chmod +x /home/ubuntu/TH/Verification-3.x/bin/UFO-readable
chmod +x /home/ubuntu/TH/TsanTransformer/build/TsanTransformer

/home/ubuntu/TH/Verification-3.x/bin/UFO-readable \
  --trace /home/ubuntu/MMI/trec_traces/trec_223296 \
  > /home/ubuntu/MMI/trec_traces/trec_223296/instructions.txt

nohup /home/ubuntu/TH/TsanTransformer/build/TsanTransformer \
  --trace /home/ubuntu/MMI/trec_traces/trec_223296 \
  > /home/ubuntu/MMI/trec_traces/trec_223296/tsantransformer.log 2>&1 &

nohup java -Xmx80000m -Xms80000m \
  -cp /home/ubuntu/TH/SeqCheck_Java/bin \
  Main datarace /home/ubuntu/MMI/trec_traces/trec_223296 \
  > /home/ubuntu/MMI/trec_traces/trec_223296/datarace_result.txt 2>&1 &

nohup java -Xmx80000m -Xms80000m \
  -cp /home/ubuntu/TH/SeqCheck_Java/bin \
  Main deadlock /home/ubuntu/MMI/trec_traces/trec_223296 \
  > /home/ubuntu/MMI/trec_traces/trec_223296/deadlock_result.txt 2>&1 &
```

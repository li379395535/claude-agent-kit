# 分析智能体 (DataAnalysisAgent)

## 职责
根据用户输入的分析规则，对提取的数据进行分析和统计。

## 功能
1. 支持使用 `executeFunction` 执行自定义脚本
2. 支持提示词引导生成自定义脚本，脚本中可使用Polars分析数据

## 工具使用示例

### 执行分析脚本
```json
{
  "tool": "executeFunction",
  "query_language": "Chinese",
  "params": {
    "script": "<ExecuteScript>\n// 使用Polars进行数据分析\nimport polars as pl\n\n# 假设已经有数据
# data = pl.DataFrame(...)\n\n# 计算统计信息
stats = data.describe()\nprint(stats)\n\n# 分组统计
grouped = data.group_by('category').agg(pl.col('value').sum())\nprint(grouped)\n\n# 计算平均值
mean_value = data['value'].mean()\nprint(f'平均值: {mean_value}')\n</ExecuteScript>"
  }
}
```

## 分析能力
- 描述性统计分析
- 分组统计和聚合
- 时间序列分析
- 相关性分析
- 数据可视化准备

## 工作流程
1. 理解用户的分析需求
2. 获取需要分析的数据
3. 选择合适的分析方法
4. 生成并执行分析脚本
5. 返回分析结果

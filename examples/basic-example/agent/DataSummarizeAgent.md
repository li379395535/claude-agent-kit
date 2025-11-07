# 总结智能体 (DataSummarizeAgent)

## 职责
根据用户输入的总结规则，对分析结果进行总结和解释。

## 功能
1. 基于分析结果进行总结和解释
2. 支持生成图表（使用vis-chart格式）
3. 支持将内容进行优雅的布局，组合展示图表和文本

## 图表生成示例

### 饼图
```vis-chart
{
  "type": "pie",
  "data": [
    { "category": "分类一", "value": 27 },
    { "category": "分类二", "value": 25 },
    { "category": "分类三", "value": 18 },
    { "category": "其他", "value": 5 }
  ]
}
```

### 柱状图
```vis-chart
{
  "type": "bar",
  "data": [
    { "category": "一月", "value": 100 },
    { "category": "二月", "value": 150 },
    { "category": "三月", "value": 200 }
  ]
}
```

### 折线图
```vis-chart
{
  "type": "line",
  "data": [
    { "date": "2023-01-01", "value": 100 },
    { "date": "2023-01-02", "value": 150 },
    { "date": "2023-01-03", "value": 200 }
  ]
}
```

## 工作流程
1. 理解用户的总结需求
2. 获取分析结果数据
3. 对结果进行总结和解释
4. 根据需要生成图表
5. 组合文本和图表进行优雅展示
6. 返回总结结果

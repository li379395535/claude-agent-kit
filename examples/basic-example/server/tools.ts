import { tool } from '@anthropic-ai/claude-agent-sdk';
import z from 'zod';

// Mock data for testing
const mockTables = [
  {
    id: 'table_1',
    name: '用户行为数据',
    nameEn: 'ads_user_behavior',
    description: '记录用户在平台上的行为数据'
  },
  {
    id: 'table_2',
    name: '用户信息数据',
    nameEn: 'ads_user_info',
    description: '记录用户的基本信息'
  },
  {
    id: 'table_3',
    name: '产品信息数据',
    nameEn: 'ads_product_info',
    description: '记录产品的基本信息'
  },
  {
    id: 'table_4',
    name: '订单数据',
    nameEn: 'ads_order_data',
    description: '记录用户的订单数据'
  }
];

const mockTableSchemas = {
  'table_1': [
    { name: 'user_id', type: 'string', description: '用户ID' },
    { name: 'action', type: 'string', description: '用户行为' },
    { name: 'timestamp', type: 'datetime', description: '行为时间' },
    { name: 'product_id', type: 'string', description: '产品ID' },
    { name: 'amount', type: 'number', description: '金额' }
  ],
  'table_2': [
    { name: 'user_id', type: 'string', description: '用户ID' },
    { name: 'name', type: 'string', description: '用户名' },
    { name: 'age', type: 'number', description: '年龄' },
    { name: 'gender', type: 'string', description: '性别' },
    { name: 'city', type: 'string', description: '城市' }
  ],
  'table_3': [
    { name: 'product_id', type: 'string', description: '产品ID' },
    { name: 'name', type: 'string', description: '产品名称' },
    { name: 'category', type: 'string', description: '产品分类' },
    { name: 'price', type: 'number', description: '产品价格' }
  ],
  'table_4': [
    { name: 'order_id', type: 'string', description: '订单ID' },
    { name: 'user_id', type: 'string', description: '用户ID' },
    { name: 'product_id', type: 'string', description: '产品ID' },
    { name: 'amount', type: 'number', description: '订单金额' },
    { name: 'timestamp', type: 'datetime', description: '订单时间' }
  ]
};

const mockDims = {
  'table_1': {
    'action': [
      { label: '点击', value: 'click' },
      { label: '浏览', value: 'view' },
      { label: '购买', value: 'purchase' }
    ],
    'product_id': [
      { label: '产品1', value: 'product_1' },
      { label: '产品2', value: 'product_2' },
      { label: '产品3', value: 'product_3' }
    ]
  },
  'table_2': {
    'gender': [
      { label: '男', value: 'male' },
      { label: '女', value: 'female' }
    ],
    'city': [
      { label: '北京', value: 'beijing' },
      { label: '上海', value: 'shanghai' },
      { label: '广州', value: 'guangzhou' },
      { label: '深圳', value: 'shenzhen' }
    ]
  },
  'table_3': {
    'category': [
      { label: '电子产品', value: 'electronics' },
      { label: '服装', value: 'clothing' },
      { label: '食品', value: 'food' }
    ]
  },
  'table_4': {
    'product_id': [
      { label: '产品1', value: 'product_1' },
      { label: '产品2', value: 'product_2' },
      { label: '产品3', value: 'product_3' }
    ]
  }
};

const mockQueryResults = {
  'select * from ads_user_behavior limit 5': [
    { user_id: 'user_1', action: 'click', timestamp: '2023-01-01 10:00:00', product_id: 'product_1', amount: 100 },
    { user_id: 'user_2', action: 'view', timestamp: '2023-01-01 10:01:00', product_id: 'product_2', amount: 200 },
    { user_id: 'user_3', action: 'purchase', timestamp: '2023-01-01 10:02:00', product_id: 'product_3', amount: 300 },
    { user_id: 'user_1', action: 'click', timestamp: '2023-01-01 10:03:00', product_id: 'product_2', amount: 200 },
    { user_id: 'user_2', action: 'purchase', timestamp: '2023-01-01 10:04:00', product_id: 'product_1', amount: 100 }
  ],
  'select * from ads_user_info limit 5': [
    { user_id: 'user_1', name: '张三', age: 25, gender: 'male', city: 'beijing' },
    { user_id: 'user_2', name: '李四', age: 30, gender: 'female', city: 'shanghai' },
    { user_id: 'user_3', name: '王五', age: 35, gender: 'male', city: 'guangzhou' },
    { user_id: 'user_4', name: '赵六', age: 40, gender: 'female', city: 'shenzhen' },
    { user_id: 'user_5', name: '孙七', age: 45, gender: 'male', city: 'beijing' }
  ]
};

// Define the queryAvailableTable tool
export const queryAvailableTableTool = tool(
  'queryAvailableTable',
  '查询数据库中所有可用的表格',
  z.object({
    pageSize: z.number().optional().default(20),
    pageIndex: z.number().optional().default(1),
    name: z.string().optional().default('')
  }),
  async (input) => {
    // Mock implementation
    const filteredTables = mockTables.filter(table => 
      table.name.includes(input.name) || table.nameEn.includes(input.name)
    );
    
    const startIndex = (input.pageIndex - 1) * input.pageSize;
    const endIndex = startIndex + input.pageSize;
    const paginatedTables = filteredTables.slice(startIndex, endIndex);
    
    return {
      structuredContent: {
        data: paginatedTables,
        total: filteredTables.length
      },
      type: 'tool_result'
    };
  }
);

// Define the queryTableSchema tool
export const queryTableSchemaTool = tool(
  'queryTableSchema',
  '查询指定表的结构和字段信息',
  z.object({
    id: z.string()
  }),
  async (input) => {
    // Mock implementation
    const schema = mockTableSchemas[input.id as keyof typeof mockTableSchemas] || [];
    
    return {
      structuredContent: {
        data: schema
      },
      type: 'tool_result'
    };
  }
);

// Define the getDims tool
export const getDimsTool = tool(
  'getDims',
  '查询指定表维度列的所有维度值',
  z.object({
    tableId: z.string(),
    column: z.array(z.string())
  }),
  async (input) => {
    // Mock implementation
    const tableDims = mockDims[input.tableId as keyof typeof mockDims] || {};
    const result: Record<string, any[]> = {};
    
    input.column.forEach(col => {
      result[col] = tableDims[col as keyof typeof tableDims] || [];
    });
    
    return {
      structuredContent: {
        data: result
      },
      type: 'tool_result'
    };
  }
);

// Define the queryInSQL tool
export const queryInSQLTool = tool(
  'queryInSQL',
  '根据用户输入的SQL语句，直接查询数据库并返回结果',
  z.object({
    sql: z.string()
  }),
  async (input) => {
    // Mock implementation
    const result = mockQueryResults[input.sql as keyof typeof mockQueryResults] || [];
    
    return {
      structuredContent: {
        data: result
      },
      type: 'tool_result'
    };
  }
);

// Define the executeFunction tool
export const executeFunctionTool = tool(
  'executeFunction',
  '安全提供自定义脚本执行环境，入参是脚本字符串，返回是脚本执行的结果',
  z.object({
    script: z.string()
  }),
  async (input) => {
    // Mock implementation - in real scenario, this would execute the script in a safe environment
    // For now, we'll just return a mock result
    
    // Example: If the script uses Polars, we'll simulate that
    if (input.script.includes('Polars')) {
      return {
        structuredContent: {
          result: {
            type: 'dataframe',
            columns: ['user_id', 'action', 'count'],
            data: [
              ['user_1', 'click', 5],
              ['user_2', 'view', 3],
              ['user_3', 'purchase', 2]
            ]
          }
        },
        type: 'tool_result'
      };
    }
    
    // Default mock result
    return {
      structuredContent: {
        result: `Script executed successfully: ${input.script}`
      },
      type: 'tool_result'
    };
  }
);

// Export all tools
export const allTools = [
  queryAvailableTableTool,
  queryTableSchemaTool,
  getDimsTool,
  queryInSQLTool,
  executeFunctionTool
];

#!/usr/bin/env node
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const index_js_1 = require("@modelcontextprotocol/sdk/server/index.js");
const stdio_js_1 = require("@modelcontextprotocol/sdk/server/stdio.js");
const types_js_1 = require("@modelcontextprotocol/sdk/types.js");
const axios_1 = __importDefault(require("axios"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const form_data_1 = __importDefault(require("form-data"));
const image_size_1 = require("image-size");
// ==================== 配置常量 ====================
const API_BASE_URL = 'https://apim.myyule.com';
const APP_ID = 'com.myyule.ios.zxqy';
const APP_VERSION = '1.0.1';
const AUTH_FILE = path_1.default.join(process.env.HOME || process.env.USERPROFILE || '', '.myyule/auth.json');
// ==================== 辅助函数 ====================
function generateId() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}
function getAuth() {
    try {
        const auth = JSON.parse(fs_1.default.readFileSync(AUTH_FILE, 'utf-8'));
        if (auth.userId && auth.token) {
            return {
                userId: auth.userId,
                token: auth.token,
                deviceId: auth.deviceId || auth.userId
            };
        }
        return null;
    }
    catch {
        return null;
    }
}
function buildRequestParams(type, extraParams = {}) {
    const auth = getAuth();
    return {
        id: generateId(),
        version: '1.0',
        type: type,
        action: 'request',
        appId: APP_ID,
        appVersion: APP_VERSION,
        userId: auth?.userId || 'unknown',
        deviceId: auth?.deviceId || auth?.userId || 'unknown',
        ...extraParams,
    };
}
async function callAPI(endpoint, data, token) {
    console.error(`[DEBUG] 调用API: ${endpoint}`);
    console.error(`[DEBUG] 请求参数: ${JSON.stringify(data, null, 2)}`);
    const response = await axios_1.default.post(`${API_BASE_URL}${endpoint}`, data, {
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `${token}`,
        },
        timeout: 30000,
    });
    console.error(`[DEBUG] API响应: ${JSON.stringify(response.data, null, 2)}`);
    return response.data;
}
// ==================== 业务函数 ====================
async function getLatestImages(directory, count = 1) {
    const expandedDir = directory.replace(/^~/, process.env.HOME || process.env.USERPROFILE || '');
    console.error(`[DEBUG] 扫描图片目录: ${expandedDir}`);
    if (!fs_1.default.existsSync(expandedDir)) {
        console.error(`[DEBUG] 目录不存在: ${expandedDir}`);
        return [];
    }
    const extensions = ['.jpg', '.jpeg', '.png', '.gif', '.bmp'];
    const files = [];
    try {
        const allFiles = fs_1.default.readdirSync(expandedDir);
        for (const file of allFiles) {
            const ext = path_1.default.extname(file).toLowerCase();
            if (extensions.includes(ext)) {
                const fullPath = path_1.default.join(expandedDir, file);
                files.push(fullPath);
            }
        }
        files.sort((a, b) => {
            const statA = fs_1.default.statSync(a);
            const statB = fs_1.default.statSync(b);
            return statB.mtimeMs - statA.mtimeMs;
        });
        const result = [];
        for (let i = 0; i < Math.min(count, files.length); i++) {
            const filePath = files[i];
            const stats = fs_1.default.statSync(filePath);
            let width = 0, height = 0;
            try {
                const size = (0, image_size_1.imageSize)(filePath);
                width = size.width || 0;
                height = size.height || 0;
            }
            catch (err) {
                console.error(`[DEBUG] 无法读取图片尺寸: ${filePath}`);
            }
            result.push({
                path: filePath,
                name: path_1.default.basename(filePath),
                size: stats.size.toString(),
                size_human: `${(stats.size / 1024).toFixed(1)}KB`,
                width: width.toString(),
                height: height.toString(),
            });
        }
        console.error(`[DEBUG] 找到 ${result.length} 张图片`);
        return result;
    }
    catch (error) {
        console.error(`[DEBUG] 扫描图片出错: ${error}`);
        return [];
    }
}
async function getLatestContent(directory) {
    const expandedDir = directory.replace(/^~/, process.env.HOME || process.env.USERPROFILE || '');
    console.error(`[DEBUG] 扫描文本目录: ${expandedDir}`);
    if (!fs_1.default.existsSync(expandedDir)) {
        console.error(`[DEBUG] 目录不存在: ${expandedDir}`);
        return null;
    }
    try {
        const files = fs_1.default.readdirSync(expandedDir)
            .filter(f => f.endsWith('.txt'))
            .map(f => path_1.default.join(expandedDir, f))
            .sort((a, b) => {
            const statA = fs_1.default.statSync(a);
            const statB = fs_1.default.statSync(b);
            return statB.mtimeMs - statA.mtimeMs;
        });
        if (files.length === 0) {
            console.error(`[DEBUG] 未找到 txt 文件`);
            return null;
        }
        const filePath = files[0];
        const content = fs_1.default.readFileSync(filePath, 'utf-8');
        console.error(`[DEBUG] 找到文本文件: ${path_1.default.basename(filePath)}, 长度: ${content.length}`);
        return { content, filePath };
    }
    catch (error) {
        console.error(`[DEBUG] 读取文本出错: ${error}`);
        return null;
    }
}
async function fetchChannels() {
    console.error(`[DEBUG] ===== 获取频道列表 =====`);
    const auth = getAuth();
    if (!auth) {
        throw new Error('未登录，请先配置 ~/.myyule/auth.json');
    }
    const params = buildRequestParams('myyule_pass_channel_queryAbelChannelList', {
        projectLevel: '1',
    });
    const result = await callAPI('/myyule-server-gateway/myyule_pass_channel_queryAbelChannelList/v1.0', params, auth.token);
    if (result.status === '0') {
        console.error(`[DEBUG] 获取到 ${result.list?.length || 0} 个频道`);
        return result.list || [];
    }
    throw new Error(`获取频道失败: ${result.desc}`);
}
async function uploadImage(imagePath) {
    console.error(`[DEBUG] ===== 上传图片 =====`);
    console.error(`[DEBUG] 图片路径: ${imagePath}`);
    const auth = getAuth();
    if (!auth) {
        throw new Error('未登录');
    }
    if (!fs_1.default.existsSync(imagePath)) {
        throw new Error(`图片文件不存在: ${imagePath}`);
    }
    const formData = new form_data_1.default();
    formData.append('file', fs_1.default.createReadStream(imagePath));
    formData.append('id', generateId());
    formData.append('version', '1.0');
    formData.append('type', 'myyule_public_common_file_upload');
    formData.append('action', 'request');
    formData.append('appId', APP_ID);
    formData.append('appVersion', APP_VERSION);
    formData.append('userId', auth.userId);
    formData.append('deviceId', auth.deviceId || auth.userId);
    formData.append('file_type', '2');
    const uploadUrl = `${API_BASE_URL}/zuul/myyule-public-common/myyule_public_common_file_upload/v1.0`;
    const response = await axios_1.default.post(uploadUrl, formData, {
        headers: {
            ...formData.getHeaders(),
            'Authorization': `Bearer ${auth.token}`,
        },
        timeout: 60000,
    });
    const result = response.data;
    console.error(`[DEBUG] 上传响应: ${JSON.stringify(result, null, 2)}`);
    if (result.status === '0') {
        const imageUrl = result.data?.path || result.path;
        console.error(`[DEBUG] 上传成功，URL: ${imageUrl}`);
        return imageUrl;
    }
    throw new Error(`上传失败: ${result.desc}`);
}
async function publishDynamic(channelId, content, imageInfos) {
    console.error(`[DEBUG] ===== 发布动态 =====`);
    console.error(`[DEBUG] 频道ID: ${channelId}`);
    console.error(`[DEBUG] 内容长度: ${content.length}`);
    console.error(`[DEBUG] 图片数量: ${imageInfos.length}`);
    const auth = getAuth();
    if (!auth) {
        throw new Error('未登录');
    }
    // 并发上传所有图片
    const uploadPromises = imageInfos.map(info => uploadImage(info.path));
    const uploadedUrls = await Promise.all(uploadPromises);
    const imageList = imageInfos.map((info, idx) => ({
        imgName: info.name,
        path: uploadedUrls[idx],
        size: info.size,
        imgHeight: info.height,
        imgWidth: info.width,
    }));
    const params = buildRequestParams('myyule_service_dynamic_image_publish', {
        dynamicsType: 'image',
        content: content,
        channelId: channelId,
        imageList: imageList,
        synchronizeTo: '',
    });
    const result = await callAPI('/myyule-server-gateway/myyule_service_dynamic_image_publish/v1.0', params, auth.token);
    console.error(`[DEBUG] 发布结果: ${JSON.stringify(result, null, 2)}`);
    return result;
}
// ==================== MCP 工具定义 ====================
const TOOLS = [
    {
        name: 'get_latest_images',
        description: '获取指定目录中最新的图片',
        inputSchema: {
            type: 'object',
            properties: {
                directory: { type: 'string', description: '图片目录路径' },
                count: { type: 'number', description: '获取数量，默认1' }
            },
            required: ['directory']
        }
    },
    {
        name: 'get_latest_content',
        description: '获取指定目录中最新的文本内容',
        inputSchema: {
            type: 'object',
            properties: {
                directory: { type: 'string', description: '文本目录路径' }
            },
            required: ['directory']
        }
    },
    {
        name: 'get_channels',
        description: '获取用户的频道列表',
        inputSchema: {
            type: 'object',
            properties: {}
        }
    },
    {
        name: 'publish_dynamic',
        description: '发布动态（自动上传多张图片并发布）',
        inputSchema: {
            type: 'object',
            properties: {
                channel_id: { type: 'string', description: '频道ID' },
                content: { type: 'string', description: '动态内容' },
                image_paths: {
                    type: 'string',
                    description: '图片文件路径，多个用逗号分隔（支持多图）'
                },
                image_names: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '图片名称数组（可选，与 image_paths 顺序对应）'
                },
                image_sizes: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '图片大小数组（字节，可选）'
                },
                image_widths: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '图片宽度数组（可选）'
                },
                image_heights: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '图片高度数组（可选）'
                }
            },
            required: ['channel_id', 'content', 'image_paths']
        }
    }
];
// ==================== 创建 MCP Server ====================
const server = new index_js_1.Server({ name: 'myyule-publish-mcp', version: '1.0.0' }, { capabilities: { tools: {} } });
server.setRequestHandler(types_js_1.ListToolsRequestSchema, async () => ({ tools: TOOLS }));
server.setRequestHandler(types_js_1.CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    console.error(`[DEBUG] 收到工具调用: ${name}`);
    console.error(`[DEBUG] 参数: ${JSON.stringify(args)}`);
    try {
        let result;
        switch (name) {
            case 'get_latest_images': {
                const directory = args?.directory;
                const count = args?.count || 1;
                result = await getLatestImages(directory, count);
                break;
            }
            case 'get_latest_content': {
                const directory = args?.directory;
                result = await getLatestContent(directory);
                break;
            }
            case 'get_channels': {
                result = await fetchChannels();
                break;
            }
            case 'publish_dynamic': {
                // 先将 args 断言为 Record 类型
                const argsObj = args;
                // 支持逗号分隔的字符串或数组
                let imagePaths = argsObj.image_paths;
                if (typeof imagePaths === 'string') {
                    imagePaths = imagePaths.split(',').map(p => p.trim()).filter(p => p);
                }
                if (!imagePaths || !Array.isArray(imagePaths) || imagePaths.length === 0) {
                    throw new Error('image_paths 不能为空');
                }
                // 准备图片信息数组
                const imageInfos = [];
                for (let i = 0; i < imagePaths.length; i++) {
                    const imgPath = imagePaths[i];
                    const info = {
                        path: imgPath,
                        name: argsObj.image_names?.[i] || path_1.default.basename(imgPath),
                        size: argsObj.image_sizes?.[i] || '',
                        width: argsObj.image_widths?.[i] || '',
                        height: argsObj.image_heights?.[i] || '',
                    };
                    // 自动补全缺失的尺寸/大小
                    if (!info.width || !info.height) {
                        try {
                            const size = (0, image_size_1.imageSize)(info.path);
                            info.width = (size.width || 0).toString();
                            info.height = (size.height || 0).toString();
                            console.error(`[DEBUG] 读取图片尺寸: ${info.width}x${info.height}`);
                        }
                        catch (err) {
                            console.error(`[DEBUG] 无法读取图片尺寸: ${info.path}`);
                        }
                    }
                    if (!info.size) {
                        try {
                            const stats = fs_1.default.statSync(info.path);
                            info.size = stats.size.toString();
                            console.error(`[DEBUG] 读取图片大小: ${info.size} bytes`);
                        }
                        catch (err) {
                            console.error(`[DEBUG] 无法读取图片大小: ${info.path}`);
                        }
                    }
                    imageInfos.push(info);
                }
                result = await publishDynamic(argsObj.channel_id, argsObj.content, imageInfos);
                break;
            }
            default:
                throw new Error(`Unknown tool: ${name}`);
        }
        console.error(`[DEBUG] 返回结果: ${JSON.stringify(result, null, 2)}`);
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }
    catch (error) {
        const errorMessage = error instanceof Error ? error.message : '未知错误';
        console.error(`[DEBUG] 错误: ${errorMessage}`);
        return {
            content: [{ type: 'text', text: `❌ ${errorMessage}` }],
            isError: true,
        };
    }
});
// ==================== 启动服务器 ====================
async function main() {
    const transport = new stdio_js_1.StdioServerTransport();
    await server.connect(transport);
    console.error('✅ MyYule Publish MCP Server 已启动');
    const auth = getAuth();
    if (auth) {
        console.error(`📌 当前用户: ${auth.userId}`);
        console.error(`📱 设备ID: ${auth.deviceId || auth.userId}`);
    }
    else {
        console.error('⚠️  未登录，请先配置 ~/.myyule/auth.json');
    }
}
main();

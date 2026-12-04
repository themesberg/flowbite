/* eslint-disable @typescript-eslint/no-var-requires */
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const CssMinimizerPlugin = require('css-minimizer-webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');
const { SourceMapDevToolPlugin, BannerPlugin } = require('webpack');
const { readFileSync } = require('fs');
const path = require('path');

module.exports = {
    entry: {
        flowbite: path.resolve(__dirname, 'src/index.umd.ts'),
        'flowbite.min': path.resolve(__dirname, 'src/index.umd.ts'),
        'flowbite.turbo': path.resolve(__dirname, 'src/index.turbo.ts'),
        'flowbite.turbo.min': path.resolve(__dirname, 'src/index.turbo.ts'),
        'flowbite.phoenix': path.resolve(__dirname, 'src/index.phoenix.ts'),
        'flowbite.phoenix.min': path.resolve(__dirname, 'src/index.phoenix.ts'),
        docs: path.resolve(__dirname, 'src/docs.js'),
        'docs-wysiwyg.min': path.resolve(__dirname, 'src/docs-wysiwyg.js'),
        'docs-charts.min': path.resolve(__dirname, 'src/docs-charts.js'),
        'docs-datatables.min': path.resolve(__dirname, 'src/docs-datatables.js'),
        'docs-ui-sdk.min': {
            import: path.resolve(__dirname, 'src/docs-ui-sdk.js'),
            library: { name: 'FlowbiteUISDK', type: 'umd' },
        },
    },
    devtool: 'inline-source-map',
    output: {
        filename: '[name].js',
        libraryTarget: 'umd',
        library: 'Flowbite',
        umdNamedDefine: true,
        path: path.resolve(__dirname, 'static/'),
    },
    module: {
        rules: [
            {
                test: /\.js$/,
                enforce: 'pre',
                use: ['source-map-loader'],
            },
            {
                test: /\.js$/,
                exclude: /node_modules/,
                use: {
                    loader: 'babel-loader',
                    options: {
                        presets: ['@babel/preset-env'],
                    },
                },
            },
            {
                test: /\.css$/,
                use: [MiniCssExtractPlugin.loader, 'css-loader'],
            },
            {
                test: /\.(png|jpg|gif|svg)$/,
                loader: 'file-loader',
                options: {
                    outputPath: 'static/images/',
                },
            },
            {
                test: /\.(ttf|eot|svg|gif|woff|woff2)(\?v=[0-9]\.[0-9]\.[0-9])?$/,
                use: [
                    {
                        loader: 'file-loader',
                    },
                ],
            },
            {
                test: /assets[\\/]agentic[\\/].*\.ts$/,
                use: [
                    {
                        loader: 'ts-loader',
                        options: {
                            transpileOnly: true,
                            compilerOptions: { module: 'esnext' },
                        },
                    },
                ],
            },
            {
                test: /\.ts$/,
                exclude: path.resolve(__dirname, 'assets/agentic'),
                use: [
                    {
                        loader: 'ts-loader',
                        options: {
                            transpileOnly: true,
                        },
                    },
                ],
            },
        ],
    },
    resolve: {
        alias: { flowbite$: path.resolve(__dirname, 'src/index.ts') },
        extensions: ['.tsx', '.ts', '.js', '.jsx', '.css'],
    },
    plugins: [
        new BannerPlugin({
            banner: readFileSync(
                path.resolve(__dirname, 'LICENSE-datepicker'),
                'utf8'
            ),
            test: /^(flowbite|docs-ui-sdk).*\.js$/,
        }),
        new MiniCssExtractPlugin(),
        new SourceMapDevToolPlugin({
            filename: '[file].map',
        }),
    ],
    optimization: {
        minimize: true,
        minimizer: [
            // For webpack@5 you can use the `...` syntax to extend existing minimizers (i.e. `terser-webpack-plugin`), uncomment the next line
            // `...`,
            new CssMinimizerPlugin(),
            new TerserPlugin({
                include: /\.min\.(css|js)$/,
                extractComments: false,
                terserOptions: {
                    format: {
                        comments: /^!/,
                    },
                },
            }),
        ],
    },
    target: ['web', 'es5'],
    experiments: {
        topLevelAwait: true,
    },
};

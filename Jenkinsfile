pipeline {
    agent { label 'docker-linux' }
    triggers {
        githubPush()
    }
    options {
        skipDefaultCheckout()
        disableConcurrentBuilds()
        timeout(time: 20, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '20', artifactNumToKeepStr: '10'))
    }
    parameters {
        choice(name: 'ACTION', choices: ['deploy', 'build-only', 'rollback'], description: '构建并发布、仅构建或回滚到上一版')
        choice(name: 'DEPLOY_ENV', choices: ['prod', 'test', 'dev'], description: '应用构建环境，发布地址由下方参数指定')
        string(name: 'DEPLOY_HOST', defaultValue: params.DEPLOY_HOST ?: '192.168.3.253', trim: true, description: 'SSH 主机')
        string(name: 'DEPLOY_PORT', defaultValue: params.DEPLOY_PORT ?: '22', trim: true, description: 'SSH 端口')
        string(name: 'DEPLOY_DIR', defaultValue: params.DEPLOY_DIR ?: '/opt/1panel/www/sites/web-home', trim: true, description: '宿主机站点目录')
        string(name: 'SSH_CREDENTIAL_ID', defaultValue: params.SSH_CREDENTIAL_ID ?: 'web-home-deploy-ssh', trim: true, description: 'SSH 用户名和私钥凭据 ID')
        string(name: 'KEEP_RELEASES', defaultValue: params.KEEP_RELEASES ?: '5', trim: true, description: '保留版本数，包含当前版本')
        booleanParam(name: 'SKIP_TESTS', defaultValue: false, description: '跳过单元和组件测试')
        string(name: 'PUBLIC_HEALTH_URL', defaultValue: params.PUBLIC_HEALTH_URL ?: 'http://192.168.3.253/healthz', trim: true, description: '发布或回滚后检查的 HTTP(S) 地址')
    }
    environment {
        CI = 'true'
    }
    stages {
        stage('Checkout & Resolve Environment') {
            steps {
                dir('reports') { deleteDir() }
                dir('release') { deleteDir() }
                dir('.next') { deleteDir() }
                checkout scm
                script {
                    env.ACTION = params.ACTION ?: 'deploy'
                    env.DEPLOY_ENV = params.DEPLOY_ENV ?: 'prod'
                    if (!(env.ACTION in ['deploy', 'build-only', 'rollback'])) { error('Invalid ACTION') }
                    if (!(env.DEPLOY_ENV in ['prod', 'test', 'dev'])) { error('Invalid DEPLOY_ENV') }

                    env.TARGET_HOST = params.DEPLOY_HOST ?: '192.168.3.253'
                    env.TARGET_PORT = params.DEPLOY_PORT ?: '22'
                    env.TARGET_DIR = params.DEPLOY_DIR ?: '/opt/1panel/www/sites/web-home'
                    env.KEEP_RELEASES = params.KEEP_RELEASES ?: '5'
                    env.PUBLIC_HEALTH_URL = params.PUBLIC_HEALTH_URL ?: 'http://192.168.3.253/healthz'
                    if (env.ACTION != 'build-only' && !env.PUBLIC_HEALTH_URL.startsWith('http://') && !env.PUBLIC_HEALTH_URL.startsWith('https://')) {
                        error('PUBLIC_HEALTH_URL must start with http:// or https://')
                    }
                    env.SKIP_TESTS = params.SKIP_TESTS ? 'true' : 'false'
                    env.GIT_SHA = sh(script: 'git rev-parse --short=12 HEAD', returnStdout: true).trim()
                    env.ARCHIVE_PATH = "release/web-home-${env.DEPLOY_ENV}-${env.GIT_SHA}-${env.BUILD_NUMBER}.tar.gz"
                    echo "action=${env.ACTION} env=${env.DEPLOY_ENV} commit=${env.GIT_SHA}"
                }
            }
        }
        stage('Quality & Build & Package') {
            when { expression { env.ACTION != 'rollback' } }
            steps {
                sh '''
                    set -eu
                    build='
                        export HOME="$PWD/.ci/home"
                        export COREPACK_HOME="$PWD/.ci/corepack"
                        export pnpm_config_store_dir="$PWD/.ci/store"
                        mkdir -p "$HOME" "$COREPACK_HOME" "$pnpm_config_store_dir"
                        corepack pnpm install --frozen-lockfile --strict-peer-dependencies
                        corepack pnpm typecheck
                        corepack pnpm lint
                        corepack pnpm format:check
                        if [ "$SKIP_TESTS" != true ]; then
                            corepack pnpm test:ci
                        fi
                        corepack pnpm run "build:$DEPLOY_ENV"
                    '
                    if command -v node >/dev/null && node -e 'process.exit(parseInt(process.versions.node) >= 24 ? 0 : 1)' && corepack --version >/dev/null 2>&1; then
                        sh -eu -c "$build"
                    elif command -v docker >/dev/null; then
                        docker run --rm -u "$(id -u):$(id -g)" -v "$WORKSPACE:/workspace" -w /workspace -e CI -e DEPLOY_ENV -e SKIP_TESTS node:24-alpine sh -eu -c "$build"
                    else
                        echo 'Node.js >= 24 with Corepack or Docker is required' >&2
                        exit 1
                    fi
                    root=.next/standalone
                    test -s "$root/server.js"
                    test -s "$root/.next/BUILD_ID"
                    test -d "$root/.next/static"
                    test -s "$root/public/brand/topmax-logo.svg"
                    test -s "$root/public/demo/jenkins.html"
                    test -f "$root/node_modules/next/package.json"
                    echo "environment=$DEPLOY_ENV" > "$root/RELEASE.txt"
                    echo "commit=$GIT_SHA" >> "$root/RELEASE.txt"
                    echo "build=$BUILD_NUMBER" >> "$root/RELEASE.txt"
                    mkdir -p release
                    # Include dotfiles and relative pnpm links, including node_modules/.pnpm.
                    tar -czf "$ARCHIVE_PATH" -C "$root" .
                    cd release
                    archive=$(basename "$ARCHIVE_PATH")
                    sha256sum "$archive" > "$archive.sha256"
                '''
            }
        }
        stage('Deploy / Rollback') {
            when { expression { env.ACTION != 'build-only' } }
            steps {
                withCredentials([sshUserPrivateKey(
                    credentialsId: params.SSH_CREDENTIAL_ID ?: 'web-home-deploy-ssh',
                    keyFileVariable: 'SSH_KEY_FILE',
                    usernameVariable: 'SSH_USER'
                )]) {
                    sh 'bash deploy/jenkins-remote.sh "$ACTION"'
                }
            }
        }
        stage('Post-Deploy Health Check') {
            when { expression { env.ACTION != 'build-only' } }
            steps {
                sh '''
                    set -eu
                    response=$(curl -fsS --max-time 10 -w '%{http_code}' "$PUBLIC_HEALTH_URL")
                    if [ "$response" != ok200 ]; then
                        echo 'Unexpected health check response, expected ok' >&2
                        exit 1
                    fi
                '''
            }
        }
    }
    post {
        always {
            archiveArtifacts(artifacts: 'release/*.tar.gz,release/*.tar.gz.sha256,reports/junit.xml', fingerprint: true, allowEmptyArchive: true)
        }
    }
}

import { execFileSync } from 'child_process';
import { mkdtemp, rm } from 'fs/promises';
import { createServer, AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

const MAX_START_ATTEMPTS = 5;
const STOP_TIMEOUT_MS = 10_000;

// Hỏi hệ điều hành 1 cổng đang trống, để không đụng PostgreSQL đang chạy trên máy
function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

// Bật 1 PostgreSQL tạm trên máy này, tạo bảng bằng các migration của dự án.
// DATABASE_URL được ghi đè bằng địa chỉ của database tạm, nên test không đụng tới dữ liệu thật.
// Phải gọi TRƯỚC khi import code trong src. Trả về hàm tắt và xóa database tạm.
export async function startTestDatabase(): Promise<() => Promise<void>> {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const dataDir = await mkdtemp(path.join(tmpdir(), 'cinema-test-'));

  const createServerOn = (port: number) =>
    new EmbeddedPostgres({
      databaseDir: dataDir,
      port,
      user: 'test',
      password: 'test',
      persistent: true, // tự xóa thư mục ở stop() bên dưới, thư viện xóa hay lỗi trên Windows
      postgresFlags: ['-h', '127.0.0.1'], // chỉ dùng 1 địa chỉ, để trùng cổng thì báo lỗi ngay
      initdbFlags: ['--encoding=UTF8', '--locale-provider=builtin', '--builtin-locale=C.UTF-8', '--locale=C'],
      onLog: () => {},
    });

  let port = await findFreePort();
  let postgres = createServerOn(port);
  const stop = async () => {
    // Thư viện chờ mãi nếu PostgreSQL đã tắt trước đó, nên chỉ chờ tối đa STOP_TIMEOUT_MS
    await Promise.race([postgres.stop(), new Promise((resolve) => setTimeout(resolve, STOP_TIMEOUT_MS))]);
    // Windows có thể nhả file trễ: thử lại vài lần. Không xóa được thư mục tạm thì không tính là test lỗi
    await rm(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {
      console.warn(`Chưa xóa được thư mục tạm ${dataDir}`);
    });
  };

  try {
    await postgres.initialise();
    // Các file test chạy song song nên có thể tìm trúng cùng 1 cổng: không bật được thì thử cổng khác
    for (let attempt = 1; ; attempt++) {
      try {
        await postgres.start();
        break;
      } catch {
        // Tiến trình đã tự tắt. Bỏ tham chiếu tới nó, nếu không stop() của thư viện sẽ chờ mãi
        Object.assign(postgres, { process: undefined });
        if (attempt === MAX_START_ATTEMPTS) throw new Error('Không bật được PostgreSQL tạm để chạy test');
        port = await findFreePort();
        postgres = createServerOn(port);
      }
    }
    await postgres.createDatabase('cinema_test');

    // Prisma tự đọc file .env: xóa thông tin gửi email và key AI để test không bao giờ gửi thư thật hay gọi AI thật
    const names = ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'EMAIL_FROM', 'AI_API_KEY', 'AI_BASE_URL', 'AI_MODELS'];
    for (const name of names) process.env[name] = '';
    // connection_limit=25: đủ kết nối để 20 người giữ ghế thật sự chạy cùng lúc
    process.env.DATABASE_URL = `postgresql://test:test@127.0.0.1:${port}/cinema_test?connection_limit=25`;
    execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], {
      cwd: path.join(__dirname, '..'),
      stdio: 'pipe',
    });
  } catch (err) {
    await stop();
    throw err;
  }
  return stop;
}

import { execFileSync } from 'child_process';
import { mkdtemp, rm } from 'fs/promises';
import { createServer, AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

const MAX_START_ATTEMPTS = 5;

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
      persistent: false,
      postgresFlags: ['-h', '127.0.0.1'], // chỉ dùng 1 địa chỉ, để trùng cổng thì báo lỗi ngay
      initdbFlags: ['--encoding=UTF8', '--locale-provider=builtin', '--builtin-locale=C.UTF-8', '--locale=C'],
      onLog: () => {},
    });

  let port = await findFreePort();
  let postgres = createServerOn(port);
  const stop = async () => {
    await postgres.stop();
    await rm(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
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

import { execFileSync } from 'child_process';
import { mkdtemp, rm } from 'fs/promises';
import { createServer, AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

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
  const port = await findFreePort();

  const postgres = new EmbeddedPostgres({
    databaseDir: dataDir,
    port,
    user: 'test',
    password: 'test',
    persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale-provider=builtin', '--builtin-locale=C.UTF-8', '--locale=C'],
    onLog: () => {},
  });
  const stop = async () => {
    await postgres.stop();
    await rm(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };

  try {
    await postgres.initialise();
    await postgres.start();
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

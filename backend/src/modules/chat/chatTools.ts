import prisma from '../../config/prisma';
import { ONLINE_SALES_CUTOFF_MINUTES } from '../../config/constants';
import { AiTool, AiToolCall } from '../../utils/ai';
import { formatDate } from '../../utils/dateTime';
import { formatMoney } from '../../utils/formatMoney';
import { getTodayDate } from '../../utils/getTodayDate';
import { toSearchText } from '../../utils/searchText';
import { getActiveCinemas } from '../cinema/cinemaService';
import { getActiveFoods } from '../food/foodService';
import { getActiveGenres } from '../genre/genreService';
import { getMovies } from '../movie/movieService';
import { getShowtimes } from '../showtime/showtimeService';

// Các công cụ AI được gọi. Tất cả chỉ đọc dữ liệu công khai của rạp:
// AI không có cách nào giữ ghế, đặt vé, hủy vé hay xem thông tin khách hàng.

const MAX_MOVIES = 10;
const MAX_SHOWTIMES = 8;
const MAX_SUGGESTIONS = 4; // số suất gợi ý khi không có suất đúng yêu cầu
const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const FOOD_LABELS = { combo: 'Combo', popcorn: 'Bắp rang', drink: 'Nước uống', snack: 'Ăn vặt nóng', meal: 'Món no và bánh' };

type Args = Record<string, string>;
type Showtime = Awaited<ReturnType<typeof getShowtimes>>[number];

// ======================= Khai báo cho AI =======================

// Mọi tham số đều không bắt buộc. Cho phép null vì AI hay điền null vào tham số không dùng
const param = (description: string) => ({ type: ['string', 'null'], description });

function defineTool(name: string, description: string, properties: Record<string, object>): AiTool {
  return { type: 'function', function: { name, description, parameters: { type: 'object', properties } } };
}

export const chatTools: AiTool[] = [
  defineTool('search_movies', 'Tìm phim đang chiếu và sắp chiếu: thể loại, thời lượng, độ tuổi, điểm đánh giá, nội dung.', {
    name: param('Tên phim hoặc một phần tên phim'),
    genre: param('Thể loại, ví dụ Hành động'),
    status: param('now_showing (đang chiếu) hoặc coming_soon (sắp chiếu)'),
  }),
  defineTool('search_showtimes', 'Tìm suất chiếu kèm số ghế trống, giá vé từng loại ghế và link đặt vé.', {
    date: param('Ngày chiếu dạng YYYY-MM-DD. Bỏ trống: từ hôm nay trở đi'),
    from_time: param('Bắt đầu từ giờ này, dạng HH:mm'),
    to_time: param('Bắt đầu trước hoặc đúng giờ này, dạng HH:mm'),
    movie: param('Tên phim'),
    genre: param('Thể loại phim'),
    cinema: param('Tên hoặc địa chỉ rạp'),
  }),
  defineTool('get_food_menu', 'Xem thực đơn bắp nước và combo kèm giá.', {
    category: param('combo, popcorn (bắp), drink (nước), snack (ăn vặt) hoặc meal (món no). Bỏ trống: tất cả'),
  }),
];

// ======================= Hàm hỗ trợ =======================

// "2026-12-31" -> "Thứ Năm 31/12/2026"
export function describeDate(value: string): string {
  const weekday = WEEKDAYS[new Date(`${value}T00:00:00Z`).getUTCDay()];
  return `${weekday} ${value.split('-').reverse().join('/')}`;
}

// Đường dẫn trang chi tiết phim, giống getMoviePath ở frontend/src/utils/slug.ts
export function getMoviePath(title: string): string {
  return `/movie/${toSearchText(title).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
}

// Khớp cả khi khách gõ không dấu, gõ thiếu ("lat mat") hoặc gõ thừa ("phim hành động")
function isMatch(value: string, keyword: string | undefined): boolean {
  if (!keyword) return true;
  const a = toSearchText(value);
  const b = toSearchText(keyword);
  return a.includes(b) || b.includes(a);
}

function parseArgs(json: string): Args {
  try {
    const entries = Object.entries(JSON.parse(json) as object);
    return Object.fromEntries(entries.filter(([, value]) => value !== null && value !== '').map(([key, value]) => [key, String(value).trim()]));
  } catch {
    return {}; // AI viết sai định dạng thì coi như không có tham số
  }
}

type Movie = Awaited<ReturnType<typeof getMovies>>[number];
const getGenreNames = (movie: Movie | undefined) => movie?.genres.map(({ genre }) => genre.name) ?? [];

// ======================= Các công cụ =======================

async function searchMovies(args: Args): Promise<string> {
  const movies = (await getMovies({})).filter(
    (movie) =>
      isMatch(movie.title, args.name) &&
      (!args.genre || getGenreNames(movie).some((genre) => isMatch(genre, args.genre))) &&
      (!args.status || movie.status === args.status),
  );
  if (movies.length === 0) {
    const genres = (await getActiveGenres()).map((genre) => genre.name).join(', ');
    return `Rạp không có phim nào khớp. Các thể loại của rạp: ${genres}`;
  }

  const lines = movies.slice(0, MAX_MOVIES).map((movie) => {
    const release = movie.releaseDate ? ` từ ${describeDate(formatDate(movie.releaseDate))}` : '';
    const end = movie.endDate ? ` đến ${describeDate(formatDate(movie.endDate))}` : '';
    const rating = movie.averageRating ? `${movie.averageRating.toFixed(1)}/5 sao (${movie.ratingCount} lượt)` : 'chưa có đánh giá';
    const parts = [
      movie.title,
      `${movie.status === 'now_showing' ? 'đang chiếu' : 'sắp chiếu'}${release}${end}`,
      getGenreNames(movie).join(', '),
      `${movie.duration} phút`,
      movie.ageRating,
      rating,
      getMoviePath(movie.title),
    ];
    // Hỏi về 1, 2 phim cụ thể thì mới kèm nội dung, để danh sách dài không tốn hạn mức AI
    if (movies.length <= 2) {
      parts.push(`Ngôn ngữ: ${movie.language ?? 'chưa rõ'}. Đạo diễn: ${movie.director ?? 'chưa rõ'}. Diễn viên: ${movie.castList ?? 'chưa rõ'}`);
      parts.push(`Nội dung: ${(movie.description ?? 'chưa có').slice(0, 600)}`);
    }
    return `- ${parts.filter(Boolean).join(' | ')}`;
  });
  if (movies.length > MAX_MOVIES) lines.push(`Còn ${movies.length - MAX_MOVIES} phim khác chưa liệt kê`);
  return lines.join('\n');
}

// Số ghế trống của từng loại ghế, và số ghế trống liền nhau nhiều nhất trong 1 hàng
async function describeSeats(showtimeIds: number[]): Promise<Map<number, string>> {
  const tickets = await prisma.ticket.findMany({
    where: { showtimeId: { in: showtimeIds }, seat: { isRemoved: false } },
    select: {
      showtimeId: true,
      status: true,
      lockedUntil: true,
      seat: { select: { rowLabel: true, columnNumber: true, seatType: { select: { name: true, price: true } } } },
    },
    orderBy: [{ seat: { rowLabel: 'asc' } }, { seat: { columnNumber: 'asc' } }],
  });

  const now = new Date();
  const showtimes = new Map<number, Map<string, { price: string; free: number; previous: string; run: number; longest: number }>>();
  for (const { showtimeId, status, lockedUntil, seat } of tickets) {
    const types = showtimes.get(showtimeId) ?? new Map();
    showtimes.set(showtimeId, types);
    const type = types.get(seat.seatType.name) ?? { price: formatMoney(seat.seatType.price), free: 0, previous: '', run: 0, longest: 0 };
    types.set(seat.seatType.name, type);

    // Ghế người khác giữ đã quá hạn thì chọn được, giống quy tắc lúc giữ ghế
    const isFree = status === 'available' || (status === 'locked' && lockedUntil !== null && lockedUntil <= now);
    if (!isFree) continue;
    type.free++;
    type.run = type.previous === `${seat.rowLabel}${seat.columnNumber - 1}` ? type.run + 1 : 1;
    type.previous = `${seat.rowLabel}${seat.columnNumber}`;
    type.longest = Math.max(type.longest, type.run);
  }

  return new Map(
    [...showtimes].map(([id, types]) => [
      id,
      [...types]
        .map(([name, type]) => (type.free === 0 ? `${name} hết ghế` : `${name} còn ${type.free} ghế, liền nhau tối đa ${type.longest}, ${type.price}/ghế`))
        .join('; '),
    ]),
  );
}

async function searchShowtimes(args: Args): Promise<string> {
  const [allShowtimes, movies, cinemas] = await Promise.all([getShowtimes({}), getMovies({}), getActiveCinemas()]);
  const movieById = new Map(movies.map((movie) => [movie.id, movie]));
  const cinemaById = new Map(cinemas.map((cinema) => [cinema.id, cinema]));
  const getStartAt = ({ showDate, startTime }: Showtime) => new Date(`${showDate}T${startTime}:00+07:00`).getTime();

  // Số điều kiện khách hỏi mà suất chiếu đáp ứng. Đúng phim quan trọng hơn các điều kiện còn lại
  const conditions: [name: string, weight: number, isMet: (showtime: Showtime) => boolean][] = [
    ['phim', 5, ({ movie }) => isMatch(movie.title, args.movie)],
    ['thể loại', 1, ({ movie }) => !args.genre || getGenreNames(movieById.get(movie.id)).some((genre) => isMatch(genre, args.genre))],
    ['rạp', 1, ({ room }) => isMatch(`${room.cinema.name} ${cinemaById.get(room.cinema.id)?.address}`, args.cinema)],
    ['ngày', 1, ({ showDate }) => !args.date || showDate === args.date],
    [
      'giờ',
      1,
      ({ startTime }) =>
        (!args.from_time || startTime >= args.from_time.padStart(5, '0')) && (!args.to_time || startTime <= args.to_time.padStart(5, '0')),
    ],
  ];
  const getScore = (showtime: Showtime) => conditions.reduce((sum, [, weight, isMet]) => sum + (isMet(showtime) ? weight : 0), 0);
  const fullScore = conditions.reduce((sum, [, weight]) => sum + weight, 0);

  // Chỉ các suất ở rạp đang hoạt động
  const active = allShowtimes.filter((showtime) => cinemaById.has(showtime.room.cinema.id));
  const upcoming = active.filter((showtime) => getStartAt(showtime) > Date.now());
  const found = upcoming.filter((showtime) => getScore(showtime) === fullScore);

  // Không có suất khớp thì đưa các suất đáp ứng nhiều điều kiện nhất, để AI gợi ý thay vì chỉ nói không có
  const bestScore = Math.max(...upcoming.map(getScore));
  const list = found.length > 0 ? found : upcoming.filter((showtime) => getScore(showtime) === bestScore);
  if (list.length === 0) return 'Rạp chưa có suất chiếu nào sắp tới';

  const shown = list.slice(0, found.length > 0 ? MAX_SHOWTIMES : MAX_SUGGESTIONS);
  const seats = await describeSeats(shown.map((showtime) => showtime.id));
  const lines = shown.map((showtime) => {
    const onSale = Date.now() < getStartAt(showtime) - ONLINE_SALES_CUTOFF_MINUTES * 60 * 1000;
    const differences = conditions.filter(([, , isMet]) => !isMet(showtime)).map(([name]) => name);
    return `- ${[
      differences.length > 0 && `KHÁC ${differences.join(', ')} khách hỏi`,
      `${showtime.startTime}-${showtime.endTime} ${describeDate(showtime.showDate)}`,
      showtime.movie.title,
      getGenreNames(movieById.get(showtime.movie.id)).join(', '),
      showtime.movie.ageRating,
      `${showtime.room.cinema.name}, ${showtime.room.name}`,
      seats.get(showtime.id) ?? 'chưa mở bán ghế',
      onSale ? `/booking/${showtime.id}` : 'đã ngừng bán online, mua tại quầy',
    ]
      .filter(Boolean)
      .join(' | ')}`;
  });
  if (found.length === 0) {
    const started = active.some((showtime) => getStartAt(showtime) <= Date.now() && getScore(showtime) === fullScore);
    const isPastDate = args.date !== undefined && args.date < formatDate(getTodayDate());
    lines.unshift(
      isPastDate
        ? 'Ngày khách hỏi ĐÃ QUA: không tra được suất cũ và không mua vé được nữa, hãy nói rõ điều này. Suất sắp tới để gợi ý:'
        : started
        ? 'KHÔNG còn suất nào khớp: các suất đúng yêu cầu ĐÃ CHIẾU RỒI, hãy nói rõ điều này với khách. Suất gần giống để gợi ý:'
        : 'KHÔNG có suất nào khớp yêu cầu, hãy nói rõ điều này trước. Suất gần giống để gợi ý:',
    );
  }
  if (list.length > shown.length) lines.push(`Còn ${list.length - shown.length} suất khác chưa liệt kê`);
  return lines.join('\n');
}

async function getFoodMenu(args: Args): Promise<string> {
  const foods = await getActiveFoods();
  const chosen = foods.filter((food) => food.category === args.category);
  const list = chosen.length > 0 ? chosen : foods;
  if (list.length === 0) return 'Rạp chưa có món nào đang bán';
  return list
    .map((food) => `- ${FOOD_LABELS[food.category]}: ${food.name} | ${formatMoney(food.price)}${food.description ? ` | ${food.description}` : ''}`)
    .join('\n');
}

const handlers = new Map<string, (args: Args) => Promise<string>>([
  ['search_movies', searchMovies],
  ['search_showtimes', searchShowtimes],
  ['get_food_menu', getFoodMenu],
]);

export async function runChatTool({ function: { name, arguments: json } }: AiToolCall): Promise<string> {
  const handler = handlers.get(name);
  return handler ? handler(parseArgs(json)) : 'Không có công cụ này';
}

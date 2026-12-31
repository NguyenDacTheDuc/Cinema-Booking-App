import prisma from '../../config/prisma';
import { AppError } from '../../utils/appError';
import { getShowtimeEndAt } from '../../utils/dateTime';
import { getTodayDate } from '../../utils/getTodayDate';

// Gắn điểm trung bình và số lượt đánh giá vào danh sách phim
export async function withRatings<T extends { id: number }>(movies: T[]) {
  const groups = await prisma.rating.groupBy({
    by: ['movieId'],
    where: { movieId: { in: movies.map((movie) => movie.id) } },
    _avg: { stars: true },
    _count: true,
  });
  const byMovie = new Map(groups.map((group) => [group.movieId, group]));
  return movies.map((movie) => {
    const group = byMovie.get(movie.id);
    return { ...movie, averageRating: group?._avg.stars ?? null, ratingCount: group?._count ?? 0 };
  });
}

// Khách: các phim mình đã đánh giá
export async function getMyRatings(userId: number) {
  return prisma.rating.findMany({ where: { userId }, select: { movieId: true, stars: true } });
}

// Khách: chấm sao cho phim. Phải có đơn đã thanh toán và suất chiếu của đơn đó đã kết thúc.
// Mỗi người chỉ có 1 đánh giá cho mỗi phim, chấm lại thì thay số sao cũ.
export async function rateMovie(userId: number, movieId: number, stars: number) {
  const bookings = await prisma.booking.findMany({
    where: { userId, status: 'confirmed', showtime: { movieId, showDate: { lte: getTodayDate() } } },
    select: { showtime: { select: { showDate: true, startTime: true, endTime: true } } },
  });
  const hasWatched = bookings.some(({ showtime }) => getShowtimeEndAt(showtime).getTime() <= Date.now());
  if (!hasWatched) {
    throw new AppError('Bạn chỉ đánh giá được phim đã xem, sau khi suất chiếu kết thúc', 403);
  }

  return prisma.rating.upsert({
    where: { userId_movieId: { userId, movieId } },
    create: { userId, movieId, stars },
    update: { stars },
    select: { movieId: true, stars: true },
  });
}

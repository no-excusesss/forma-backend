import { ValidateDto } from './validation.js';
import { CreateProfileDto, UpdateProfileDto } from '../user/dto/profile.dto.js';
import {
  CreateProductDto,
  ProductQueryDto,
} from '../products/dto/product.dto.js';
import { CreateReviewDto } from '../reviews/dto/review.dto.js';
import { ratingSummary } from './database.js';

describe('Marketplace validation and ratings', () => {
  it('normalizes usernames and rejects mass-assigned account fields', async () => {
    const pipe = new ValidateDto(CreateProfileDto);
    expect(
      (
        await pipe.transform({
          firstName: ' Ada ',
          lastName: ' Obi ',
          username: ' ADA_OBI ',
        })
      ).username,
    ).toBe('ada_obi');
    await expect(
      pipe.transform({
        firstName: 'Ada',
        lastName: 'Obi',
        username: 'ada_obi',
        email: 'forged@example.com',
      }),
    ).rejects.toThrow();
    await expect(
      pipe.transform({
        firstName: 'Ada',
        lastName: 'Obi',
        username: 'ada_obi',
        userId: 999,
      }),
    ).rejects.toThrow();
  });

  it('rejects null for non-nullable partial fields while allowing optional details to be cleared', async () => {
    const pipe = new ValidateDto(UpdateProfileDto);
    await expect(pipe.transform({ firstName: null })).rejects.toThrow();
    expect((await pipe.transform({ bio: null })).bio).toBeNull();
  });

  it('bounds pagination and converts query integers', async () => {
    const pipe = new ValidateDto(ProductQueryDto);
    const query = await pipe.transform({ page: '2', limit: '10' });
    expect([query.page, query.limit]).toEqual([2, 10]);
    for (const invalid of [
      { limit: '101' },
      { page: '-1' },
      { sort: 'DROP TABLE' },
      { status: 'DRAFT' },
    ]) {
      await expect(pipe.transform(invalid)).rejects.toThrow();
    }
  });

  it('rejects negative or over-precision prices and invalid stock', async () => {
    const pipe = new ValidateDto(CreateProductDto);
    const data = {
      title: 'Product',
      description: 'A valid product description.',
      price: '10.25',
      currency: 'NGN',
      categoryId: 1,
      stockQuantity: 2,
      country: 'Nigeria',
      state: 'Lagos',
      city: 'Ikeja',
    };
    await expect(pipe.transform(data)).resolves.toBeDefined();
    for (const bad of [
      { price: '-1' },
      { price: '1.999' },
      { stockQuantity: -1 },
      { stockQuantity: 1.5 },
      { stockQuantity: true },
      { stockQuantity: '' },
      { categoryId: true },
      { currency: 'FAKE' },
      { sellerId: 42 },
    ]) {
      await expect(pipe.transform({ ...data, ...bad })).rejects.toThrow();
    }
  });

  it('requires a real rating and does not accept reviewer IDs', async () => {
    const pipe = new ValidateDto(CreateReviewDto);
    for (const rating of [0, 6, 1.5, '5', null])
      await expect(
        pipe.transform({ rating, comment: 'Review' }),
      ).rejects.toThrow();
    await expect(
      pipe.transform({ rating: 5, comment: 'Review', reviewerId: 12 }),
    ).rejects.toThrow();
  });

  it('calculates empty and weighted rating distributions without cached counters', () => {
    expect(ratingSummary([])).toEqual({
      averageRating: 0,
      totalReviews: 0,
      ratingDistribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 },
    });
    expect(
      ratingSummary([
        { rating: 5, _count: { _all: 2 } },
        { rating: 2, _count: { _all: 1 } },
      ]),
    ).toEqual({
      averageRating: 4,
      totalReviews: 3,
      ratingDistribution: { '1': 0, '2': 1, '3': 0, '4': 0, '5': 2 },
    });
  });
});

using HappyHoliday.Contracts;
using HappyHoliday.Data;
using HappyHoliday.Models;
using HappyHoliday.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HappyHoliday.Controllers;

[ApiController, Authorize(Roles = "client,manager,admin")]
public sealed class ReviewsController(AppDbContext db, TimeProvider clock) : ControllerBase
{
    private static object View(EventReview review) => new { review.Id, review.OrderId, review.Rating, review.Comment,
        review.SubmittedAt, services = review.Services.Select(s => new { s.ServiceId, s.ServiceName, s.Rating }) };

    [HttpGet("api/orders/{orderId}/review")]
    public async Task<IActionResult> Get(string orderId, CancellationToken ct)
    {
        if (!await OrderAccess.Visible(db, User).AnyAsync(o => o.Id == orderId, ct)) return NotFound();
        var review = await db.Reviews.AsNoTracking().Include(r => r.Services).SingleOrDefaultAsync(r => r.OrderId == orderId, ct);
        return review is null ? NotFound() : Ok(View(review));
    }
    [HttpPost("api/orders/{orderId}/review"), Authorize(Roles = "client")]
    public async Task<IActionResult> Submit(string orderId, ReviewDto dto, CancellationToken ct)
    {
        if (dto.Services is null || dto.Services.Any(s => s is null) || dto.Services.Select(s => s.ServiceId).Distinct().Count() != dto.Services.Count)
            return BadRequest(new ProblemDetails { Detail = "Supply each service rating at most once." });
        await using var transaction = await BookingTransaction.BeginAsync(db, ct);
        var order = await OrderAccess.Visible(db, User).SingleOrDefaultAsync(o => o.Id == orderId, ct);
        if (order is null) return NotFound();
        if (order.Status != "completed" || order.EndDate > clock.GetUtcNow().UtcDateTime
            || !order.PaymentConfirmedAt.HasValue || order.PaidAmount < order.TotalAmount)
            throw new BookingException(409, "Reviews are available after your paid event has completed.");
        if (dto.Services.Any(s => !order.OrderServices.Any(line => line.EventServiceId == s.ServiceId)))
            return BadRequest(new ProblemDetails { Detail = "Only services in this completed booking can be rated." });
        var existing = await db.Reviews.Include(r => r.Services).SingleOrDefaultAsync(r => r.OrderId == orderId, ct);
        var comment = dto.Comment?.Trim() ?? "";
        if (existing is not null)
        {
            if (existing.Rating == dto.Rating && existing.Comment == comment && existing.Services.Count == dto.Services.Count
                && existing.Services.All(s => dto.Services.Any(x => x.ServiceId == s.ServiceId && x.Rating == s.Rating))) return Ok(View(existing));
            throw new BookingException(409, "This event already has a submitted review.");
        }
        var review = new EventReview { OrderId = orderId, Rating = dto.Rating, Comment = comment, SubmittedAt = BookingRules.UtcNow(clock),
            Services = dto.Services.Select(s => new ServiceReview { ServiceId = s.ServiceId,
                ServiceName = order.OrderServices.Single(line => line.EventServiceId == s.ServiceId).Name, Rating = s.Rating }).ToList() };
        db.Reviews.Add(review);
        db.AuditEntries.Add(new AuditEntry { Action = "review-submitted", TargetId = orderId,
            ActorId = OrderAccess.UserId(User), At = review.SubmittedAt, Details = "Completed-event venue and optional service ratings." });
        await db.SaveChangesAsync(ct); await transaction.CommitAsync(ct);
        return Ok(View(review));
    }

    [HttpGet("api/reviews/summary")]
    public async Task<IActionResult> Summary(CancellationToken ct)
    {
        // Catalogue aggregates contain no client identifiers or private contact details.
        var venues = await db.Reviews.AsNoTracking().GroupBy(r => r.Order.PremiseId)
            .Select(g => new { premiseId = g.Key, count = g.Count(), average = g.Average(r => (decimal)r.Rating) }).ToListAsync(ct);
        var services = await db.ServiceReviews.AsNoTracking().GroupBy(r => r.ServiceId)
            .Select(g => new { serviceId = g.Key, count = g.Count(), average = g.Average(r => (decimal)r.Rating) }).ToListAsync(ct);
        return Ok(new { venues, services });
    }
    // Story 19.2: review browser for managers and admins — search, filters, sorting and paging over the reviews they may see.
    // Client identity is never returned; managers only see reviews of their assigned bookings.
    [HttpGet("api/reviews/feedback"), Authorize(Roles = "manager,admin")]
    public async Task<IActionResult> Feedback([FromQuery] int page = 1, [FromQuery] int pageSize = 30, [FromQuery] string? q = null,
        [FromQuery] int? rating = null, [FromQuery] Guid? premiseId = null, [FromQuery] Guid? serviceId = null,
        [FromQuery] bool withComment = false, [FromQuery] string sort = "newest", CancellationToken ct = default)
    {
        if (page < 1 || page > 100000 || pageSize is < 1 or > 50 || rating is < 1 or > 5 || (q?.Length ?? 0) > 100) return BadRequest();
        var visibleIds = OrderAccess.Visible(db, User).Select(o => o.Id);
        var scoped = db.Reviews.AsNoTracking().Where(r => visibleIds.Contains(r.OrderId));
        if (premiseId.HasValue) scoped = scoped.Where(r => r.Order.PremiseId == premiseId);
        if (serviceId.HasValue) scoped = scoped.Where(r => r.Services.Any(s => s.ServiceId == serviceId));
        if (withComment) scoped = scoped.Where(r => r.Comment != "");
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = $"%{q.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_")}%";
            scoped = scoped.Where(r => EF.Functions.ILike(r.Comment, term, "\\") || EF.Functions.ILike(r.OrderId, term, "\\")
                || EF.Functions.ILike(r.Order.PremiseName, term, "\\") || r.Services.Any(s => EF.Functions.ILike(s.ServiceName, term, "\\")));
        }
        // star counts ignore the star filter itself, so the chips show what each choice would return
        var stars = await scoped.GroupBy(r => r.Rating).Select(g => new { rating = g.Key, count = g.Count() }).ToListAsync(ct);
        var query = rating.HasValue ? scoped.Where(r => r.Rating == rating) : scoped;
        query = sort switch
        {
            "oldest" => query.OrderBy(r => r.SubmittedAt).ThenBy(r => r.Id),
            "highest" => query.OrderByDescending(r => r.Rating).ThenByDescending(r => r.SubmittedAt).ThenBy(r => r.Id),
            "lowest" => query.OrderBy(r => r.Rating).ThenByDescending(r => r.SubmittedAt).ThenBy(r => r.Id),
            "event" => query.OrderByDescending(r => r.Order.EventDate).ThenBy(r => r.Id),
            _ => query.OrderByDescending(r => r.SubmittedAt).ThenBy(r => r.Id),
        };
        var total = await query.CountAsync(ct);
        var items = await query.Skip((page - 1) * pageSize).Take(pageSize).Select(r => new {
            r.Id, r.OrderId, r.Rating, r.Comment, r.SubmittedAt, premiseId = r.Order.PremiseId, venue = r.Order.PremiseName,
            address = r.Order.PremiseAddress, eventDate = r.Order.EventDate,
            services = r.Services.OrderBy(s => s.ServiceName).Select(s => new { s.ServiceId, s.ServiceName, s.Rating }) }).ToListAsync(ct);
        return Ok(new { total, page, pageSize, stars, average = total == 0 ? 0 : await query.AverageAsync(r => (decimal)r.Rating, ct), items });
    }
}
